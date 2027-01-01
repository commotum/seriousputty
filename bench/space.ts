export const policyNames = {
  constant: "Constant", wrap: "Wrap", edge: "Edge", reflect: "Reflect", symmetric: "Symmetric",
} as const;
export type Policy = keyof typeof policyNames;
export const policies = Object.keys(policyNames) as Policy[];
export type Boundary = { policy: "constant"; value: number } | { policy: Exclude<Policy, "constant"> };

// Time is implicit in the picker. A vertex ID and a Cartesian index both
// occupy one spatial slot but enumerate different addresses from State.
export type Axes = number | "v";
export const presets = [0, 1, 2, 3] as const;
export type Space = {axes: Axes[]; boundaries: Boundary[]};
export const initialSpace: Space = {axes:[], boundaries:[]};

export function axesLabel(axes: Axes | "n") {
  return "T + " + (axes === "v" ? "V" : axes === "n" ? "ND" : axes + "D");
}

export function dimensionError(text: string, items: Axes[], original?: Axes) {
  const rank = Number(text);
  if (!/^\d+$/.test(text.trim())) return "Enter a whole number of 0 or more.";
  if (!Number.isSafeInteger(rank)) return "Use a whole number below 9,007,199,254,740,992.";
  if (rank !== original && items.includes(rank)) return axesLabel(rank) + " is already selected.";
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

export function spacePlan(space: Space) {
  const choices = distinct(space.boundaries);
  const constants = choices.filter(b => b.policy === "constant");
  const fields = [...new Set(space.axes)].map(axes => {
    // Scalars have no exterior. Vertices can use constants for unknown IDs,
    // but the default box normalizers need ordered integer grid extents.
    if (axes === 0) return {axes, boundaries:[null]};
    if (axes === "v") return {axes, boundaries:constants.length ? constants : [null]};
    return {axes, boundaries:choices};
  });
  return {fields, count:fields.reduce((n, field) => n + field.boundaries.length, 0)};
}
export type Plan = ReturnType<typeof spacePlan>;

export function specification(space: Space) {
  const {fields, count} = spacePlan(space);
  return {
    schema: "seriousputty.space.v3",
    count,
    spaces: fields.filter(f => f.boundaries.length).map(({axes, boundaries}) => ({
      spatial_ndim: axes === "v" ? 1 : axes,
      coordinates: axes === "v" ? "relational" : "cartesian",
      boundaries,
    })),
  };
}

export function restoreSpace(raw: string | null): Space | null {
  if (!raw) return null;
  try {
    const {axes, boundaries}: Space = JSON.parse(raw);
    if (!Array.isArray(axes) || !axes.every(a => a === "v" || (Number.isSafeInteger(a) && a >= 0)) ||
        !Array.isArray(boundaries) || !boundaries.every(b => policies.includes(b.policy) &&
          (b.policy !== "constant" || validConstant(b.value)))) return null;
    return {axes:[...new Set(axes)], boundaries:distinct(boundaries)};
  } catch {
    return null;
  }
}
