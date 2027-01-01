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

// Each card contributes lengths to the same pool. Keep a range's exact
// bounds so e.g. 5 through 30 by 2 still ends at 30 when reopened.
export type Length = {id: number; values: number[]; bounds?: string[]};
export type Space = {
  ranks: Rank[];
  boundaries: Boundary[];
  lengths: Length[];
  excluded: string[];
};

export const initialSpace: Space = {ranks: [], boundaries: [], lengths: [], excluded: []};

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

// Lists and ranges are combined *before* the product. Duplicate lengths
// keep their first position, including across overlapping cards.
export function lengthPool(lengths: Length[]) {
  return [...new Set(lengths.flatMap(card => card.values))];
}

export function shapeKey(shape: number[]) {
  return shape.join("×");
}

export function shapePlan(rank: Rank, lengths: number[], omissions: string[]) {
  const total = lengths.length ** rank;
  const index = new Map(lengths.map((value, i) => [value, i]));
  const excluded = new Set<string>();
  const skipped: number[] = [];
  for (const key of omissions) {
    if (!rank || excluded.has(key)) continue;
    const shape = key.split("×").map(Number);
    if (shape.length !== rank || !shape.every(n => index.has(n))) continue;
    excluded.add(key);
    skipped.push(shape.reduce((n, value) => n * lengths.length + index.get(value)!, 0));
  }
  skipped.sort((a, b) => a - b);

  // Read any one tuple directly. Even a 256³ sweep only stores the lengths
  // and the exceptions. The rightmost axis changes fastest.
  function shapeAt(position: number) {
    const shape: number[] = [];
    for (let i = rank - 1; i >= 0; i--) {
      shape[i] = lengths[position % lengths.length];
      position = Math.floor(position / lengths.length);
    }
    return shape;
  }
  return {rank, total, count:total - excluded.size, shapeAt, excluded, skipped};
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
  const lengths = lengthPool(space.lengths);
  const scale = lengths.reduce((max, n) => Math.max(max, n), 1);
  const fields = ranks.filter(rank => space.ranks.includes(rank) && (!rank || lengths.length)).map(rank => {
    const shapes = shapePlan(rank, lengths, space.excluded);
    const policies = rank === 0 ? [null] : choices;
    return {...shapes, scale, policies, environments:shapes.count * policies.length};
  });
  return {
    lengths, fields,
    shapes: fields.reduce((sum, f) => sum + f.count, 0),
    environments: fields.reduce((sum, f) => sum + f.environments, 0),
  };
}
export type Plan = ReturnType<typeof spacePlan>;
export type Shapes = Plan["fields"][number];

// Reuse the compact v2 export. Each spatial axis independently draws from
// the same pool. A scalar has no spatial sizes and no boundary.
export function specification(space: Space) {
  const plan = spacePlan(space);
  return {
    schema: "seriousputty.space.v2",
    environments: plan.environments,
    spaces: plan.fields.filter(f => f.environments).map(({rank, policies, excluded}) => ({
      axes: dimensions(rank).map(a => a.toLowerCase()),
      coordinates: "cartesian",
      boundaries: policies,
      sizes: axes.slice(0, rank).map(axis => ({axes:[axis.toLowerCase()], values:plan.lengths})),
      exclude: [...excluded].map(key => key.split("×").map(Number)),
    })),
  };
}

export function restoreSpace(raw: string | null): Space | null {
  if (!raw) return null;
  try {
    const saved: Space = JSON.parse(raw);
    if (!Array.isArray(saved.ranks) || !saved.ranks.every(r => ranks.includes(r)) ||
        !Array.isArray(saved.boundaries) || !saved.boundaries.every(b => policies.includes(b.policy) &&
          (b.policy !== "constant" || validConstant(b.value))) ||
        !Array.isArray(saved.excluded) || !saved.excluded.every(key => typeof key === "string") ||
        !Array.isArray(saved.lengths)) return null;
    const ids = new Set<number>();
    for (const card of saved.lengths) {
      if (!Number.isSafeInteger(card.id) || ids.has(card.id) || !Array.isArray(card.values)) return null;
      ids.add(card.id);
      const values = card.bounds ? rangeValues(card.bounds[0],card.bounds[1],card.bounds[2]) : parseValues(card.values.join(","));
      if (JSON.stringify(values) !== JSON.stringify(card.values)) return null;
    }
    return {...saved, boundaries:distinct(saved.boundaries)};
  } catch {
    return null;
  }
}
