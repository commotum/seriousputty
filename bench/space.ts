// Spatial extents only. The history axis comes from the program's neighborhood.
export const ranks = [0, 1, 2, 3] as const;
export const policyNames = {
  constant: "Constant", wrap: "Wrap", edge: "Edge", reflect: "Reflect", symmetric: "Symmetric",
} as const;
export type Policy = keyof typeof policyNames;
export const policies = Object.keys(policyNames) as Policy[];
export type Boundary = { policy: "constant"; value: number } | { policy: Exclude<Policy, "constant"> };
export const axes = ["X", "Y", "Z"] as const;
export type Rank = typeof ranks[number];
export type SpatialRank = Exclude<Rank, 0>;
export type Schedule = {
  // The editor keeps creation order across ranks even when a rank is hidden.
  order?: number;
  axes: number[][];
  // links[i] ties axis i + 1 to axis i. Unlinking restores its own list.
  links: boolean[];
  excluded: string[];
};

export type Space = {
  ranks: Rank[];
  boundaries: Boundary[];
  sizes: Record<SpatialRank, Schedule[]>;
};

export const initialSpace: Space = {
  ranks: [],
  boundaries: [],
  sizes: {1: [], 2: [], 3: []},
};

export function emptySchedule(rank: SpatialRank): Schedule {
  return {axes:Array.from({length:rank}, () => []), links:Array(rank - 1).fill(false), excluded:[]};
}

export function boundaryLabel(b: Boundary) {
  return b.policy === "constant" ? `Constant ${b.value}` : policyNames[b.policy];
}

// Each configured boundary is one choice. Preserve insertion order across
// the gallery, the Cartesian product, saved drafts and downloaded JSON.
function distinct(items: Boundary[]) {
  return [...new Map(items.map(b => [b.policy === "constant" ? b.value : b.policy, b])).values()];
}

export type BoundaryDraft = {
  items: Boundary[];
  index: number | null; // null adds a new entry
  input: string | null; // only Constant needs a parameter
};

export function startBoundary(items: Boundary[], index: number | null = null): BoundaryDraft {
  const item = index === null ? null : items[index];
  return {items, index, input: item?.policy === "constant" ? String(item.value) : null};
}

function validConstant(n: number) {
  return Number.isFinite(n) && (!Number.isInteger(n) || Number.isSafeInteger(n));
}

// A list fills multiple slots at once. Keep incomplete text out of the model.
export function resolveBoundaries({items, index, input}: BoundaryDraft): {items: Boundary[]; error?: string} {
  if (input === null || (index === null && !input.trim())) return {items};
  if (!input.trim()) return {items, error: "Enter a value or remove the boundary."};
  const parts = input.trim().replace(/,$/, "").split(/[,\s]+/);
  if (parts.some(s => !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s) || !validConstant(Number(s))))
    return {items, error: "Use numbers separated by commas or spaces."};
  const values = [...new Set(parts.map(Number))];
  const rest = items.filter((_, i) => i !== index);
  const used = new Set(rest.flatMap(b => b.policy === "constant" ? [b.value] : []));
  const additions = values.filter(n => !used.has(n)).map(value => ({policy: "constant" as const, value}));
  if (!additions.length) return {items, error: "That constant is already in the set."};
  const at = index ?? items.length;
  return {items: [...rest.slice(0, at), ...additions, ...rest.slice(at)]};
}

export function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter(v => v !== item) : [...list, item];
}

export function dimensions(rank: Rank) {
  return ["T", ...axes.slice(0, rank)];
}

export const maxValues = 256;

function positiveInt(raw: string) {
  const n = Number(raw);
  if (!/^\d+$/.test(raw.trim()) || !Number.isSafeInteger(n) || n < 1)
    throw new Error("Use positive whole numbers.");
  return n;
}

export function parseValues(text: string): number[] {
  const values = [...new Set(text.trim().split(/[,\s]+/).map(positiveInt))];
  if (values.length > maxValues) throw new Error("Use at most " + maxValues + " values per axis.");
  return values;
}

export function rangeValues(from: string, to: string, step: string): number[] {
  const [a, b, delta] = [from, to, step].map(positiveInt);
  if (b < a) throw new Error("End must be at least the start.");
  const count = Math.floor((b - a) / delta) + 1;
  if (count > maxValues) throw new Error("Use at most " + maxValues + " values per axis.");
  return Array.from({ length: count }, (_, i) => a + i * delta);
}

export function groups(schedule: Schedule) {
  const result: number[][] = [];
  schedule.axes.forEach((_, i) => {
    if (i && schedule.links[i - 1]) result[result.length - 1].push(i);
    else result.push([i]);
  });
  return result;
}

export function scaleOf(schedule: Schedule) {
  return Math.max(1, ...groups(schedule).map(g => Math.max(...schedule.axes[g[0]])));
}

export function shapeKey(shape: number[]) {
  return shape.join("×");
}

// Mixed-radix indexing keeps a 3D sweep as three lists, even for millions of shapes.
export function shapePlan(rank: Rank, schedule: Schedule | null) {
  const sets = schedule ? groups(schedule).map(indices => ({
    indices, options: schedule.axes[indices[0]],
  })) : [];
  const total = sets.reduce((n, set) => n * set.options.length, 1);
  function shapeAt(index: number) {
    const shape: number[] = [];
    for (let i = sets.length - 1; i >= 0; i--) {
      const { options, indices } = sets[i];
      const value = options[index % options.length];
      for (const axis of indices) shape[axis] = value;
      index = Math.floor(index / options.length);
    }
    return shape;
  }

  const excluded = new Set(schedule?.excluded.filter(key => {
    const shape = key.split("×").map(Number);
    return shape.length === rank && sets.every(({ options, indices }) =>
      options.includes(shape[indices[0]]) && indices.every(i => shape[i] === shape[indices[0]]));
  }));
  const count = total - excluded.size;
  function contains(shape: number[]) {
    return sets.every(({options, indices}) => options.includes(shape[indices[0]]) &&
      indices.every(i => shape[i] === shape[indices[0]])) && !excluded.has(shapeKey(shape));
  }
  return { rank, total, shapeAt, excluded, count, contains, schedule };
}

// Page through only the shapes that are in the project. Skip an entire block
// directly when no shapes have been excluded.
export function includedShapes(field: Shapes, skip: number, limit: number) {
  const result: number[][] = [];
  if (!field.count || skip >= field.count) return result;
  const origin = field.excluded.size || field.overlaps.length ? 0 : skip;
  skip -= origin;
  for (let i = origin; i < field.total && result.length < limit; i++) {
    const shape = field.shapeAt(i);
    if (field.excluded.has(shapeKey(shape)) || field.overlaps.some(p => p.contains(shape))) continue;
    if (skip) skip--;
    else result.push(shape);
  }
  return result;
}

// Intersect the short axis lists instead of expanding all the shapes. A link
// in either schedule requires equality on that pair of axes in the overlap.
function intersection(a: Schedule, b: Schedule): Schedule {
  const links = a.links.map((on,i) => on || b.links[i]);
  const result = {axes: a.axes.map((): number[] => []), links, excluded: [...a.excluded, ...b.excluded]};
  const constraints = [a,b].flatMap(s => groups(s).map(g => ({axis:g[0], values:s.axes[g[0]]})));
  for (const group of groups(result)) {
    const [first, ...rest] = constraints.filter(c => group.includes(c.axis));
    result.axes[group[0]] = first.values.filter(v => rest.every(c => c.values.includes(v)));
  }
  return result;
}

// Count a shape only on its first appearance. The overlap regions can
// themselves overlap, so subtract only the new part of each region.
function contribution(rank: Rank, plan: ReturnType<typeof shapePlan>, previous: Schedule[]) {
  let count = plan.count;
  const overlaps: ReturnType<typeof shapePlan>[] = [];
  if (plan.schedule) {
    for (const other of previous) {
      if (!count) break;
      const shared = shapePlan(rank, intersection(plan.schedule, other));
      if (!shared.count) continue;
      if (shared.count === plan.count) return {count:0, overlaps:[shared]};
      count -= contribution(rank, shared, overlaps.map(p => p.schedule!)).count;
      overlaps.push(shared);
    }
  }
  return {count, overlaps};
}

export function spacePlan(space: Space) {
  const choices = distinct(space.boundaries);
  const fields = ranks.filter(r => space.ranks.includes(r)).flatMap(rank => {
    const schedules = rank ? space.sizes[rank] : [];
    const policies = rank === 0 ? [null] : choices;
    return (rank ? schedules : [null]).map((schedule,i) => {
      const shapes = shapePlan(rank, schedule);
      const unique = contribution(rank, shapes, schedules.slice(0,i));
      return {...shapes, ...unique, policies, environments:unique.count * policies.length};
    });
  });
  return {
    fields,
    shapes: fields.reduce((sum, f) => sum + f.count, 0),
    environments: fields.reduce((sum, f) => sum + f.environments, 0),
  };
}
export type Plan = ReturnType<typeof spacePlan>;
export type Shapes = Plan["fields"][number];

// Translate the original browser draft only on resume. New drafts and exports
// use the types-3 names exclusively.
export function restoreSpace(raw: string | null): Space | null {
  if (!raw) return null;
  try {
    const {ranks, sizes, boundaries: names, constant, fixed} = JSON.parse(raw);
    if (!Array.isArray(names) || !Array.isArray(ranks) || !sizes) return null;
    const renamed: Record<string, Policy> = {
      Fixed: "constant", Periodic: "wrap", Clamp: "edge", Reflective: "reflect",
    };
    const selected: Boundary[] = [];
    for (const item of names) {
      const old = typeof item === "string";
      const policy: Policy = old ? renamed[item] ?? item.toLowerCase() : item?.policy;
      if (!policies.includes(policy)) continue;
      if (policy === "constant") {
        const value = old ? constant ?? fixed ?? 0 : item.value;
        if (validConstant(value)) selected.push({policy, value});
      } else selected.push({policy});
    }
    // Earlier drafts stored a single schedule per rank, even when empty.
    for (const rank of [1,2,3]) {
      const old = sizes[rank];
      if (!Array.isArray(old)) sizes[rank] = old.axes.some((a: number[]) => a.length) ? [old] : [];
    }
    const space: Space = {ranks, sizes, boundaries: distinct(selected)};
    spacePlan(space);
    return space;
  } catch {
    return null;
  }
}

// Exports describe the active product, without dormant settings from unselected ranks.
export function specification(space: Space) {
  const plan = spacePlan(space);
  return {
    schema: "seriousputty.space.v2",
    environments: plan.environments,
    spaces: plan.fields.filter(f => f.count).map(({ rank, policies, excluded, schedule }) => ({
      axes: dimensions(rank).map(a => a.toLowerCase()),
      coordinates: "cartesian",
      boundaries: policies,
      sizes: !schedule ? [] : groups(schedule).map(indices => ({
        axes: indices.map(i => axes[i].toLowerCase()), values: schedule.axes[indices[0]],
      })),
      exclude: [...excluded].map(key => key.split("×").map(Number)),
    })),
  };
}
