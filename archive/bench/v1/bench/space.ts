// Spatial extents only. The history axis comes from the program's neighborhood.
export const ranks = [0, 1, 2, 3] as const;
export const boundaries = ["Fixed", "Periodic", "Reflective", "Clamp", "Strict"] as const;
export const axes = ["X", "Y", "Z"] as const;
export type Rank = typeof ranks[number];
export type SpatialRank = Exclude<Rank, 0>;
export type Boundary = typeof boundaries[number];
export type Schedule = {
  axes: number[][];
  // links[i] ties axis i + 1 to axis i. Unlinking restores its own list.
  links: boolean[];
  excluded: string[];
};

export type Space = {
  ranks: Rank[];
  boundaries: Boundary[];
  fixed: 0 | 1;
  sizes: Record<SpatialRank, Schedule>;
};

export const initialSpace: Space = {
  ranks: [...ranks],
  boundaries: ["Fixed", "Periodic", "Reflective"],
  fixed: 0,
  sizes: {
    1: { axes: [[5, 10, 15]], links: [], excluded: [] },
    2: { axes: [[5, 10], [5, 10, 15]], links: [false], excluded: [] },
    3: { axes: [[5, 10, 15], [5, 10, 15], [5, 10, 15]], links: [true, true], excluded: [] },
  },
};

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

export function shapeKey(shape: number[]) {
  return shape.join("×");
}

// Mixed-radix indexing keeps a 3D sweep as three lists, even for millions of shapes.
export function spacePlan(space: Space) {
  const fields = ranks.filter(r => space.ranks.includes(r)).map(rank => {
    const schedule = rank ? space.sizes[rank] : null;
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
    const policies = rank === 0 ? [null] : boundaries.filter(b => space.boundaries.includes(b));
    return { rank, total, shapeAt, excluded, count, policies, environments: count * policies.length };
  });
  return {
    fields,
    shapes: fields.reduce((sum, f) => sum + f.count, 0),
    environments: fields.reduce((sum, f) => sum + f.environments, 0),
  };
}
export type Plan = ReturnType<typeof spacePlan>;
export type Shapes = Plan["fields"][number];

// Exports describe the active product, without dormant settings from unselected ranks.
export function specification(space: Space) {
  const plan = spacePlan(space);
  return {
    schema: "seriousputty.space.v1",
    environments: plan.environments,
    spaces: plan.fields.map(({ rank, policies, excluded }) => ({
      axes: dimensions(rank).map(a => a.toLowerCase()),
      coordinates: "cartesian",
      boundaries: policies.map(b => b === null || b === "Strict" ? null :
        b === "Fixed" ? { policy: "fixed", value: space.fixed } : { policy: b.toLowerCase() }),
      sizes: rank === 0 ? [] : groups(space.sizes[rank]).map(indices => ({
        axes: indices.map(i => axes[i].toLowerCase()), values: space.sizes[rank].axes[indices[0]],
      })),
      exclude: [...excluded].map(key => key.split("×").map(Number)),
    })),
  };
}
