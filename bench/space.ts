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

// One group supplies a length set to its own selected dimensions.
// The scalar is a group with rank 0 and no spatial lengths.
export type ShapeGroup = {id: number; ranks: Rank[]; values: number[]; bounds?: string[]};
export type Space = {
  boundaries: Boundary[];
  groups: ShapeGroup[];
  excluded: string[];
};

export const initialSpace: Space = {boundaries: [], groups: [], excluded: []};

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
  if (values.length > maxValues) throw new Error("Use at most " + maxValues + " values per card.");
  return values;
}

export function rangeValues(from: string, to: string, step: string): number[] {
  const [a, b, delta] = [from, to, step].map(positiveInt);
  if (b < a) throw new Error("End must be at least the start.");
  const count = Math.floor((b - a) / delta) + 1;
  if (count > maxValues) throw new Error("Use at most " + maxValues + " values per card.");
  return Array.from({ length: count }, (_, i) => a + i * delta);
}

export function shapeKey(shape: number[]) {
  return shape.join("×");
}

// Each group produces its own Cartesian product. When two products overlap,
// give the shared shapes to the earlier card. The remaining pieces are
// disjoint by the first axis that falls outside the earlier card's lengths.
function subtract(product: number[][], previous: Set<number>) {
  const shared = product.map(values => values.filter(n => previous.has(n)));
  if (shared.some(values => !values.length)) return [product];
  const pieces: number[][][] = [];
  for (let i = product.length - 1; i >= 0; i--) {
    const outside = product[i].filter(n => !previous.has(n));
    if (outside.length) pieces.push([...shared.slice(0,i),outside,...product.slice(i+1)]);
  }
  return pieces;
}

function products(rank: Rank, groups: number[][]) {
  if (!rank) return [[]];
  const previous: Set<number>[] = [];
  return groups.flatMap(values => {
    let parts = [Array.from({length:rank}, () => values)];
    for (const seen of previous) parts = parts.flatMap(part => subtract(part,seen));
    previous.push(new Set(values));
    return parts;
  });
}

export function shapePlan(rank: Rank, groups: number[][], omissions: string[]) {
  const excluded = new Set<string>();
  const skipped: number[] = [];
  let total = 0;
  const blocks = products(rank,groups).map(sizes => {
    const start = total;
    const count = sizes.reduce((n, values) => n * values.length, 1);
    total += count;
    const exclude: number[][] = [];
    for (const key of omissions) {
      if (!rank || excluded.has(key)) continue;
      const shape = key.split("×").map(Number);
      if (shape.length !== rank || !shape.every((n,i) => sizes[i].includes(n))) continue;
      excluded.add(key);
      exclude.push(shape);
      const index = sizes.reduce((n, values, i) => n * values.length + values.indexOf(shape[i]), 0);
      skipped.push(start + index);
    }
    return {sizes, start, count, exclude};
  });
  skipped.sort((a, b) => a - b);

  // Even a 256³ sweep stores only the input sets and the exceptions.
  function shapeAt(position: number) {
    const {start, sizes} = blocks.find(block => position < block.start + block.count)!;
    position -= start;
    const shape: number[] = [];
    for (let i = rank - 1; i >= 0; i--) {
      shape[i] = sizes[i][position % sizes[i].length];
      position = Math.floor(position / sizes[i].length);
    }
    return shape;
  }
  return {rank, total, count:total - excluded.size, shapeAt, excluded, skipped, blocks};
}

export function includedShapes(field: ReturnType<typeof shapePlan>, offset: number, limit: number) {
  const result: number[][] = [];
  if (offset >= field.count) return result;
  let i = offset;
  for (const skip of field.skipped) {
    if (skip > i) break;
    i++;
  }
  for (; i < field.total && result.length < limit; i++) {
    const shape = field.shapeAt(i);
    if (!field.excluded.has(shapeKey(shape))) result.push(shape);
  }
  return result;
}

export function spacePlan(space: Space) {
  const choices = distinct(space.boundaries);
  const fields = ranks.flatMap(rank => {
    const groups = space.groups.filter(g => g.ranks.includes(rank)).map(g => g.values);
    if (!groups.length) return [];
    const shapes = shapePlan(rank, groups, space.excluded);
    const scale = groups.reduce((n, values) => Math.max(n, ...values), 1);
    const policies = rank === 0 ? [null] : choices;
    return [{...shapes, scale, policies, environments:shapes.count * policies.length}];
  });
  return {
    fields,
    shapes: fields.reduce((sum, f) => sum + f.count, 0),
    environments: fields.reduce((sum, f) => sum + f.environments, 0),
  };
}
export type Plan = ReturnType<typeof spacePlan>;
export type Shapes = Plan["fields"][number];

// Export the same disjoint products the inspector uses, in the v2 format.
export function specification(space: Space) {
  const plan = spacePlan(space);
  return {
    schema: "seriousputty.space.v2",
    environments: plan.environments,
    spaces: plan.fields.filter(f => f.environments).flatMap(({rank, policies, blocks}) =>
      blocks.filter(b => b.count > b.exclude.length).map(({sizes, exclude}) => ({
        axes: dimensions(rank).map(a => a.toLowerCase()),
        coordinates: "cartesian",
        boundaries: policies,
        sizes: sizes.map((values,i) => ({axes:[axes[i].toLowerCase()], values})),
        exclude,
      }))),
  };
}

// The previous editor pooled every length card before crossing the axes.
// Keep that exact product when opening a saved draft in the grouped editor.
type PooledSpace = Omit<Space,"groups"> & {ranks: Rank[]; lengths: Omit<ShapeGroup,"ranks">[]};
function restoreGroups(saved: PooledSpace) {
  const groups: ShapeGroup[] = [];
  if (saved.ranks.includes(0)) groups.push({id:0, ranks:[0], values:[]});
  const spatial = saved.ranks.filter(r => r !== 0);
  if (saved.lengths.length === 1) groups.push({...saved.lengths[0],ranks:spatial});
  else if (saved.lengths.length) groups.push({
    id:1, ranks:spatial, values:[...new Set(saved.lengths.flatMap(card => card.values))],
  });
  return groups;
}

export function restoreSpace(raw: string | null): Space | null {
  if (!raw) return null;
  try {
    const saved: Space | PooledSpace = JSON.parse(raw);
    const groups = "groups" in saved ? saved.groups : restoreGroups(saved);
    if (!Array.isArray(saved.boundaries) || !saved.boundaries.every(b => policies.includes(b.policy) &&
          (b.policy !== "constant" || validConstant(b.value))) ||
        !Array.isArray(saved.excluded) || !saved.excluded.every(key => typeof key === "string") ||
        !Array.isArray(groups)) return null;
    const ids = new Set<number>();
    for (const card of groups) {
      if (!Number.isSafeInteger(card.id) || ids.has(card.id) || !Array.isArray(card.values) ||
          !Array.isArray(card.ranks) || !card.ranks.every(r => ranks.includes(r))) return null;
      ids.add(card.id);
      if (card.ranks.includes(0)) {
        if (card.ranks.length !== 1 || card.values.length || card.bounds) return null;
        continue;
      }
      if (!card.values.length || !card.values.every(v => Number.isSafeInteger(v) && v > 0) ||
          new Set(card.values).size !== card.values.length) return null;
      if (card.bounds) {
        const values = rangeValues(card.bounds[0],card.bounds[1],card.bounds[2]);
        if (JSON.stringify(values) !== JSON.stringify(card.values)) return null;
      }
    }
    return {boundaries:distinct(saved.boundaries), groups, excluded:saved.excluded};
  } catch {
    return null;
  }
}
