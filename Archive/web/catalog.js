export const gridWorld = "2d-dyadaxes";
export const datasets = {
  "0d-lagcounts": "0D Lagcounts", "1d-dyadrads": "1D Dyadrads",
  [gridWorld]: "2D Dyadaxes", "3d-dyadaxes": "3D Dyadaxes",
};
export const families = {
  temporal: "Histories", subspace: "Subspaces", body: "Geometric bodies",
  compound: "Crosses", region: "Regions", periodic: "Periodic patterns",
};
export const fields = {
  sourceWidth: "Size", axes: "Axes", form: "Form", x: "x", y: "y", z: "z",
  radius: "Radius", extent: "Extent", polarity: "Polarity",
};
export const orders = {family: "Family", name: "Name A–Z", count: "Most variants"};
export const slug = name => name.toLowerCase().replaceAll(" ", "-");
export const valueOf = (seed, key) => key === "sourceWidth" ? seed.sourceWidth : seed.parameters[key];
export const formatCount = n => n.toLocaleString("en-US");

// Keep each world's export order. Interleave worlds so the all-worlds index starts with each dimension.
export function seedEntries(catalogs, {size = "all", family, pattern, order} = {}) {
  const lists = catalogs.map(world => world.specimens.filter(seed =>
    seed.pattern && (size === "all" || String(seed.sourceWidth) === size) &&
    (!family || seed.patternFamily === family) && (!pattern || slug(seed.pattern) === pattern)
  ).map(seed => ({world, seed, layout:world.shapes[seed.sourceWidth], id:"seed-" + world.dataset + "-" + seed.id})));
  const entries = [];
  const longest = Math.max(0,...lists.map(list => list.length));
  for (let i = 0; i < longest; i++) {
    for (const list of lists) if (i < list.length) entries.push(list[i]);
  }
  if (order === "name") {
    const collator = new Intl.Collator("en", {numeric:true});
    entries.sort((a,b) => collator.compare(a.seed.name,b.seed.name));
  }
  return entries;
}

export function groupPatterns(world, size = "all") {
  const groups = new Map();
  for (const seed of world.specimens) {
    if (!seed.pattern || (size !== "all" && String(seed.sourceWidth) !== size)) continue;
    const id = slug(seed.pattern);
    if (!groups.has(id)) groups.set(id, {id, name:seed.pattern, family:seed.patternFamily, seeds:[]});
    groups.get(id).seeds.push(seed);
  }
  return [...groups.values()].map(group => ({...group, count:group.seeds.length}));
}

// Select a real catalog entry at every step. Ankos deduplicates equivalent renders,
// so available radii, forms and inversions can differ with size and orientation.
export function preferredSeed(seeds, previous) {
  let pool = seeds;
  if (pool[0].patternFamily === "temporal") {
    return pool.find(s => s.name === (previous?.name || "1011001010")) || pool[0];
  }
  for (const key of Object.keys(fields)) {
    const old = previous && valueOf(previous, key);
    if (old != null) {
      const matches = pool.filter(s => valueOf(s, key) === old);
      if (matches.length) { pool = matches; continue; }
    }
    const defaults = {form:"volume", x:0, y:0, z:0, radius:2, extent:2, polarity:"Normal"};
    const desired = defaults[key];
    const values = pool.map(s => valueOf(s, key)).filter(v => v != null);
    if (!values.length) continue;
    const best = typeof desired === "number" ? values.reduce((a,b) =>
      Math.abs(a - desired) <= Math.abs(b - desired) ? a : b) :
      values.includes(desired) ? desired : values[0];
    pool = pool.filter(s => valueOf(s, key) === best);
  }
  return pool[0];
}

export function variantControls(seeds, selected) {
  let pool = seeds;
  const controls = [];
  for (const [key, label] of Object.entries(fields)) {
    const value = valueOf(selected, key);
    if (value == null) continue;
    const values = [...new Set(pool.map(s => valueOf(s, key)).filter(v => v != null))];
    values.sort((a,b) => typeof a === "number" ? a - b : String(a).localeCompare(b));
    if (values.length > 1) controls.push({key, label, value, values, candidates:pool});
    pool = pool.filter(s => valueOf(s, key) === value);
  }
  return controls;
}

export function arranged(groups, order, family) {
  const listed = groups.filter(g => !family || g.family === family);
  const familyOrder = Object.keys(families);
  return listed.sort((a,b) => {
    if (order === "family" && a.family !== b.family) return familyOrder.indexOf(a.family) - familyOrder.indexOf(b.family);
    if (order === "family" && a.family === "subspace") {
      const dimensions = ["Point","Line","Plane","Volume"];
      return dimensions.indexOf(a.name) - dimensions.indexOf(b.name);
    }
    if (order === "count" && a.count !== b.count) return b.count - a.count;
    return a.name.localeCompare(b.name);
  });
}

export function catalogURL({page = "seeds", world, pattern, seed, size, order, family, via, grid, rule, view}) {
  const parts = [page];
  if (world) parts.push(world);
  if (page === "player") parts.push(seed);
  else if (pattern) parts.push(pattern);
  const q = new URLSearchParams();
  if (size && size !== "all") q.set("size", size);
  if (order && order !== "family") q.set("order", order);
  if (family) q.set("family", family);
  if (via === "patterns" && page !== "patterns") q.set("via", via);
  if (page !== "player" && seed) q.set("seed", seed);
  if (view === "scroll") q.set("view","scroll");
  if (page === "player" && grid) q.set("grid", grid);
  if (page === "player" && rule != null) q.set("rule", rule);
  return "#" + parts.join("/") + (q.size ? "?" + q : "");
}

export function parseRoute(hash) {
  const [path, query] = hash.replace(/^#/, "").split("?");
  const [page, id, item, legacyRule, ...extra] = path.split("/");
  const q = new URLSearchParams(query);
  const state = {page:page || "worlds", world:id, order:Object.hasOwn(orders,q.get("order")) ? q.get("order") : "family",
    family:Object.hasOwn(families,q.get("family")) ? q.get("family") : "", size:q.get("size") || "all",
    via:q.get("via") === "patterns" ? "patterns" : ""};
  if (q.get("view") === "scroll" || (id === "3d-dyadaxes" && q.get("view") === "compare")) state.view = "scroll";
  if (extra.length) return {page:"missing"};
  if (state.page === "worlds") return id ? {page:"missing"} : {...state,seed:q.get("seed")};
  if (page === "patterns") return item ? {page:"missing"} : {...state,world:undefined,pattern:id,seed:q.get("seed")};
  if (page === "seeds" && !legacyRule) return {...state, world:id || gridWorld, pattern:item, seed:q.get("seed")};
  if (page === "player") {
    if (Object.hasOwn(datasets,id) && !legacyRule) return {...state, seed:item, grid:q.get("grid"), rule:q.get("rule")};
    return {...state, world:gridWorld, seed:id || "diamond", grid:item, rule:legacyRule};
  }
  return {page:"missing"};
}
