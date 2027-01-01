// Spatial extents only. The history axis comes from the program's neighborhood.
export const ranks = [0, 1, 2, 3] as const;
export type Rank = typeof ranks[number];

// One group supplies a length set to its own selected dimensions.
// The scalar is a group with rank 0 and no spatial lengths.
export type ShapeGroup = {id: number; ranks: Rank[]; values: number[]; bounds?: string[]};
export type ShapeSelection = {
  groups: ShapeGroup[];
  excluded: string[];
};

export const initialShapes: ShapeSelection = {groups: [], excluded: []};

export function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter(v => v !== item) : [...list, item];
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

export function rankPlan(rank: Rank, groups: number[][], omissions: string[]) {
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

export function includedShapes(field: ReturnType<typeof rankPlan>, offset: number, limit: number) {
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

// Shape generation depends only on the selected ranks, lengths and omissions.
export function planShapes({groups, excluded}: ShapeSelection) {
  const fields = ranks.flatMap(rank => {
    const lengths = groups.filter(g => g.ranks.includes(rank)).map(g => g.values);
    if (!lengths.length) return [];
    const scale = lengths.reduce((n, values) => Math.max(n, ...values), 1);
    return [{...rankPlan(rank, lengths, excluded), scale}];
  });
  return {fields, shapes:fields.reduce((sum, f) => sum + f.count, 0)};
}
export type ShapePlan = ReturnType<typeof planShapes>;
export type Shapes = ShapePlan["fields"][number];

// Each sizes list follows the local array order. Its length is the spatial rank.
export function shapeProducts(selection: ShapeSelection) {
  return planShapes(selection).fields.flatMap(({blocks}) =>
    blocks.filter(b => b.count > b.exclude.length).map(({sizes, exclude}) => ({sizes, exclude})));
}

// The previous editor pooled every length card before crossing the axes.
// Keep that exact product when opening a saved draft in the grouped editor.
type PooledShapes = Omit<ShapeSelection,"groups"> & {ranks: Rank[]; lengths: Omit<ShapeGroup,"ranks">[]};
function restoreGroups(saved: PooledShapes) {
  const groups: ShapeGroup[] = [];
  if (saved.ranks.includes(0)) groups.push({id:0, ranks:[0], values:[]});
  const spatial = saved.ranks.filter(r => r !== 0);
  if (saved.lengths.length === 1) groups.push({...saved.lengths[0],ranks:spatial});
  else if (saved.lengths.length) groups.push({
    id:1, ranks:spatial, values:[...new Set(saved.lengths.flatMap(card => card.values))],
  });
  return groups;
}

export function restoreShapes(raw: string | null): ShapeSelection | null {
  if (!raw) return null;
  try {
    const saved: ShapeSelection | PooledShapes = JSON.parse(raw);
    const groups = "groups" in saved ? saved.groups : restoreGroups(saved);
    if (!Array.isArray(saved.excluded) || !saved.excluded.every(key => typeof key === "string") ||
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
    return {groups, excluded:saved.excluded};
  } catch {
    return null;
  }
}
