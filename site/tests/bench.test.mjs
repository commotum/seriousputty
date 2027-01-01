import assert from "node:assert/strict";
import test from "node:test";
import {
  boundaryLabel, includedShapes, initialSpace, lengthPool, maxValues, parseValues,
  policies, rangeValues, resolveBoundaries, restoreSpace, shapePlan, spacePlan,
  specification, startBoundary,
} from "../../bench/space.ts";

const constant = value => ({policy: "constant", value});
const boundaries = policies.map(policy => policy === "constant" ? constant(1) : {policy});
const range = (id, ...bounds) => ({id, bounds, values:rangeValues(...bounds)});
const example = {
  ranks: [0, 1, 2, 3],
  boundaries: [constant(0), {policy:"wrap"}, {policy:"reflect"}],
  lengths: [{id:1, values:[5,10,15]}],
  excluded: [],
};

test("Boundary, Rank and Length are independent selections", () => {
  assert.deepEqual(initialSpace, {ranks:[], boundaries:[], lengths:[], excluded:[]});
  assert.deepEqual(spacePlan(initialSpace), {lengths:[], fields:[], shapes:0, environments:0});
  assert.deepEqual(specification(initialSpace).spaces, []);
  const list = {...initialSpace, lengths:example.lengths};
  assert.deepEqual(spacePlan(list).lengths, [5,10,15]);
  assert.equal(spacePlan({...list, boundaries}).shapes, 0);
  assert.equal(spacePlan({...initialSpace, ranks:[2], boundaries}).environments, 0);
  const unbounded = spacePlan({...list, ranks:[2]});
  assert.equal(unbounded.shapes, 9);
  assert.equal(unbounded.environments, 0);
  assert.equal(spacePlan({...list, ranks:[2], boundaries}).environments, 45);
});

test("0D has one scalar, no lengths and no spatial boundary", () => {
  const scalar = {...initialSpace, ranks:[0]};
  const plan = spacePlan(scalar);
  assert.equal(plan.environments,1);
  assert.deepEqual(plan.fields[0].shapeAt(0),[]);
  assert.deepEqual(specification(scalar).spaces, [
    {axes:["t"], coordinates:"cartesian", boundaries:[null], sizes:[], exclude:[]},
  ]);
  assert.deepEqual(specification({...example,ranks:[0]}), specification(scalar));
  assert.deepEqual(specification({...example,boundaries:[]}), specification(scalar));
});

test("one range from 5 through 30 makes the full independent product at every selected rank", () => {
  const s = {...example, ranks:[3,2,1], lengths:[range(1,"5","30","1")]};
  const plan = spacePlan(s);
  assert.deepEqual(plan.fields.map(f => [f.rank, f.count]), [[1,26],[2,676],[3,17576]]);
  assert.equal(plan.shapes,18278);
  assert.equal(plan.environments,18278 * 3);
  const [,plane,volume] = plan.fields;
  assert.deepEqual(plane.shapeAt(1), [5,6]);
  assert.deepEqual(plane.shapeAt(26), [6,5]);
  assert.deepEqual(volume.shapeAt(677), [6,5,6]);
  assert.deepEqual(volume.shapeAt(volume.count - 1), [30,30,30]);
  assert.deepEqual(spacePlan({...s,ranks:[2]}).lengths, plan.lengths);
});

test("cards form a single ordered pool before the product, including cross-card rectangles", () => {
  const lengths = [{id:3,values:[8,12]}, range(1,"12","16","4"), {id:2,values:[8]}];
  assert.deepEqual(lengthPool(lengths),[8,12,16]);
  const plan = spacePlan({...example, ranks:[2], lengths});
  assert.deepEqual(includedShapes(plan.fields[0],0,20),[
    [8,8],[8,12],[8,16],[12,8],[12,12],[12,16],[16,8],[16,12],[16,16],
  ]);
  assert.equal(plan.environments,27);
  assert.deepEqual(lengthPool(lengths.slice(1)), [12,16,8]);
});

test("omissions belong to ordered shapes and survive changes in rank and length", () => {
  const s = {...example, excluded:["5×10","5×10","15×5×15","5×20","10"]};
  const plan = spacePlan(s);
  assert.deepEqual(plan.fields.map(f=>f.count), [1,2,8,26]);
  assert.equal(plan.environments,109);
  assert.deepEqual(includedShapes(plan.fields[2],0,3), [[5,5],[5,15],[10,5]]);
  assert.deepEqual(specification(s).spaces.map(f=>f.exclude), [[],[[10]],[[5,10]],[[15,5,15]]]);
  const changed = {...s, ranks:[2], lengths:[{id:1, values:[10,20,5]}]};
  assert.deepEqual(specification(changed).spaces[0].exclude, [[5,10],[5,20]]);
  assert.equal(spacePlan(changed).shapes,7);
  const empty = {...s, ranks:[1], excluded:["5","10","15"]};
  assert.equal(spacePlan(empty).fields[0].total,3);
  assert.equal(spacePlan(empty).fields[0].count,0);
  assert.deepEqual(specification(empty).spaces,[]);
});

test("pages skip only excluded positions, including consecutive omissions", () => {
  for (const rank of [1,2,3]) {
    const lengths = [8, 10, 4, 2, 6];
    const field = shapePlan(rank,lengths,[]);
    const shapes = Array.from({length:field.total}, (_,i) => field.shapeAt(i));
    const included = shapes.filter((_,i) => i % 4 > 1);
    const filtered = shapePlan(rank,lengths,shapes.filter((_,i) => i % 4 <= 1).map(v=>v.join("×")).reverse());
    assert.equal(filtered.count, included.length);
    for (let i = 0; i <= included.length; i++)
      assert.deepEqual(includedShapes(filtered,i,5),included.slice(i,i+5));
  }
});

test("large sweeps allow direct access to the last shapes and compact export", () => {
  const s = {...example, ranks:[3], lengths:[range(1,"1",String(maxValues),"1")], excluded:["1×2×3"]};
  const [volume] = spacePlan(s).fields;
  assert.equal(volume.total, maxValues ** 3);
  assert.deepEqual(includedShapes(volume,volume.count-2,3),
    [[maxValues,maxValues,maxValues-1],[maxValues,maxValues,maxValues]]);
  assert.ok(JSON.stringify(specification(s)).length < 5000);
});

test("drafts retain the original endpoint, even if the step misses it", () => {
  const saved = {...example, ranks:[], lengths:[range(2,"5","30","2"), {id:1,values:[2,3]}]};
  assert.equal(saved.lengths[0].values.at(-1),29);
  assert.deepEqual(restoreSpace(JSON.stringify(saved)), saved);
  assert.equal(restoreSpace("invalid"), null);
  assert.equal(restoreSpace(JSON.stringify({...example, lengths:[{id:1,values:[-1]}]})), null);
  assert.equal(restoreSpace(JSON.stringify({...example, lengths:[{id:1,values:[1],bounds:["1","5","1"]}]})), null);
});

test("Bench exports each spatial axis independently and preserves boundary order", () => {
  const spec = specification({...example, ranks: [0, 3], boundaries});
  assert.deepEqual(boundaries.map(boundaryLabel), ["Constant 1", "Wrap", "Edge", "Reflect", "Symmetric"]);
  assert.equal(spec.schema, "seriousputty.space.v2");
  assert.equal(spec.environments, 136);
  assert.deepEqual(spec.spaces[1].axes, ["t","x","y","z"]);
  assert.deepEqual(spec.spaces[1].sizes, ["x","y","z"].map(axis => ({axes:[axis],values:[5,10,15]})));
  assert.deepEqual(spec.spaces[1].boundaries, boundaries);
});

test("Reflect and Symmetric count separately and preserve the order of the cards", () => {
  const space = {...example, ranks: [1], boundaries: [{policy:"symmetric"}, {policy:"reflect"}]};
  const spec = specification(space);
  assert.equal(spec.environments, 6);
  assert.deepEqual(spec.spaces[0].boundaries, space.boundaries);
  assert.deepEqual(restoreSpace(JSON.stringify(space)), space);
});

test("each configured constant gets its own slot, environment and export entry", () => {
  const {items} = resolveBoundaries({...startBoundary([]), input:"0, 1, 2, 1"});
  assert.deepEqual(items, [constant(0), constant(1), constant(2)]);
  assert.deepEqual(resolveBoundaries({...startBoundary([]), input:"0, 1, 2, "}).items, items);
  const s = {...example, boundaries: [...items, {policy:"wrap"}]};
  const spec = specification(s);
  assert.equal(spec.environments, 39 * 4 + 1);
  assert.deepEqual(spec.spaces[0].boundaries, [null]);
  for (const field of spec.spaces.slice(1)) assert.deepEqual(field.boundaries, s.boundaries);
  assert.deepEqual(restoreSpace(JSON.stringify(s)), s);
  assert.deepEqual(specification({...s, boundaries: [...s.boundaries,constant(2),{policy:"wrap"}]}), spec);
});

test("adding and editing constants preserve every other slot", () => {
  const items = [constant(0),constant(1),{policy:"edge"}];
  assert.deepEqual(resolveBoundaries({...startBoundary(items), input:"0 2"}).items,
    [...items,constant(2)]);
  assert.deepEqual(resolveBoundaries({...startBoundary(items,1), input:"-2 3.5"}).items,
    [constant(0),constant(-2),constant(3.5),{policy:"edge"}]);
  assert.deepEqual(resolveBoundaries({...startBoundary(items,2), input:"5"}).items,
    [constant(0),constant(1),constant(5)]);
  assert.deepEqual(resolveBoundaries({...startBoundary(items), input:""}).items, items);
  for (const input of ["", "0", "x", "1, bad", "1e999", "9007199254740993"]) {
    const result = resolveBoundaries({...startBoundary(items,1), input});
    assert.ok(result.error);
    assert.deepEqual(result.items, items);
  }
});

test("Bench accepts positive integer lists and inclusive ranges with bounded expansion", () => {
  assert.deepEqual(parseValues("10 5, 15, 10"), [10, 5, 15]);
  assert.deepEqual(rangeValues("5", "15", "5"), [5, 10, 15]);
  assert.deepEqual(rangeValues("2", "9", "2"), [2, 4, 6, 8]);
  for (const value of ["", "-3", "2.5", "x", "0", "1e6", "9007199254740992"]) {
    assert.throws(() => parseValues(value), /whole numbers/);
  }
  assert.throws(() => rangeValues("5", "2", "1"), /End/);
  assert.throws(() => rangeValues("1", "5", "0"), /positive/);
  assert.throws(() => rangeValues("1", "999999999", "1"), /at most/);
});
