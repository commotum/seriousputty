import assert from "node:assert/strict";
import test from "node:test";
import {
  includedShapes, initialShapes, maxValues, parseValues, planShapes,
  rangeValues, rankPlan, restoreShapes, shapeProducts,
} from "../../bench/shape.ts";

const scalar = {id:0, ranks:[0], values:[]};
const range = (id, ranks, ...bounds) => ({id, ranks, bounds, values:rangeValues(...bounds)});
const shared = {id:1, ranks:[1,2,3], values:[5,10,15]};
const example = {
  groups: [scalar, shared],
  excluded: [],
};

test("a new shape selection starts empty", () => {
  assert.deepEqual(initialShapes, {groups:[], excluded:[]});
  assert.deepEqual(planShapes(initialShapes), {fields:[], shapes:0});
  assert.deepEqual(shapeProducts(initialShapes), []);
});

test("0D has one scalar and no spatial lengths", () => {
  const selection = {...initialShapes, groups:[scalar]};
  const plan = planShapes(selection);
  assert.equal(plan.shapes,1);
  assert.deepEqual(plan.fields[0].shapeAt(0),[]);
  assert.deepEqual(shapeProducts(selection), [{sizes:[], exclude:[]}]);
});

test("separate groups preserve the PE spatial sizes across ranks", () => {
  const selection = {...initialShapes, groups:[
    {id:1,ranks:[1],values:[123]}, {id:2,ranks:[2],values:[11]}, {id:3,ranks:[3],values:[5]},
  ]};
  const plan = planShapes(selection);
  assert.equal(plan.shapes,3);
  assert.deepEqual(plan.fields.flatMap(field => includedShapes(field,0,10)), [[123],[11,11],[5,5,5]]);
  assert.deepEqual(shapeProducts(selection).map(s => s.sizes), [[[123]],[[11],[11]],[[5],[5],[5]]]);
});

test("one range from 5 through 30 makes the full independent product at every selected rank", () => {
  const s = {...example, groups:[range(1,[3,2,1],"5","30","1")]};
  const plan = planShapes(s);
  assert.deepEqual(plan.fields.map(f => [f.rank, f.count]), [[1,26],[2,676],[3,17576]]);
  assert.equal(plan.shapes,18278);
  const [,plane,volume] = plan.fields;
  assert.deepEqual(plane.shapeAt(1), [5,6]);
  assert.deepEqual(plane.shapeAt(26), [6,5]);
  assert.deepEqual(volume.shapeAt(677), [6,5,6]);
  assert.deepEqual(volume.shapeAt(volume.count - 1), [30,30,30]);
});

test("each card crosses its own lengths, even when two cards target the same rank", () => {
  const separate = [{id:1,ranks:[2],values:[8]}, {id:2,ranks:[2],values:[12]}];
  const combined = [{id:1,ranks:[2],values:[8,12]}];
  const shapes = groups => includedShapes(planShapes({...example,groups}).fields[0],0,10);
  assert.deepEqual(shapes(separate), [[8,8],[12,12]]);
  assert.deepEqual(shapes(combined), [[8,8],[8,12],[12,8],[12,12]]);
  assert.deepEqual(shapes([...combined,range(2,[2],"12","16","4"), ...separate.map(g => ({...g,id:g.id+2}))]),
    [[8,8],[8,12],[12,8],[12,12],[12,16],[16,12],[16,16]]);
});

test("overlapping groups generate each shape once in counts, pages and exported products", () => {
  const groups = [[1,2,4], [2,4,6], [4,5,6], [1,2], [1,2,5,6]].map((values,id) => ({id,ranks:[1,2,3],values}));
  const selection = {...example, groups, excluded:["2","4×6","1×5×2","4×4×4","4×4×4","1×3"]};
  const plan = planShapes(selection);
  const products = shapeProducts(selection);
  function tuples(sets) {
    return sets.reduce((rows, values) => rows.flatMap(row => values.map(n => [...row,n])),[[]]);
  }
  for (const field of plan.fields) {
    const expected = new Set(groups.flatMap(({values}) =>
      tuples(Array(field.rank).fill(values)).map(shape => shape.join("×"))));
    assert.equal(field.total,expected.size);
    for (const key of selection.excluded) expected.delete(key);
    assert.equal(field.count,expected.size);
    const actual = includedShapes(field,0,field.total);
    assert.deepEqual(new Set(actual.map(shape => shape.join("×"))),expected);
    const exported = products.filter(s => s.sizes.length === field.rank).flatMap(s =>
      tuples(s.sizes).filter(tuple => !s.exclude.some(v => v.join() === tuple.join())));
    assert.deepEqual(exported, actual);
    for (let i = 0; i <= actual.length; i++) assert.deepEqual(includedShapes(field,i,4),actual.slice(i,i+4));
  }
});

test("old pooled drafts keep their cross-card combinations when resumed", () => {
  const pooled = {ranks:[0,1,2], lengths:[{id:2,values:[8]},{id:4,values:[12,8]}],
    boundaries:[{policy:"constant",value:0}], excluded:["12×8"]};
  const restored = restoreShapes(JSON.stringify(pooled));
  assert.deepEqual(restored.groups,[scalar,{id:1,ranks:[1,2],values:[8,12]}]);
  assert.deepEqual(includedShapes(planShapes(restored).fields[2],0,10), [[8,8],[8,12],[12,12]]);
  assert.deepEqual(restoreShapes(JSON.stringify(restored)),restored);
});

test("omissions belong to ordered shapes and survive changes in rank and length", () => {
  const s = {...example, excluded:["5×10","5×10","15×5×15","5×20","10"]};
  const plan = planShapes(s);
  assert.deepEqual(plan.fields.map(f=>f.count), [1,2,8,26]);
  assert.equal(plan.shapes,37);
  assert.deepEqual(includedShapes(plan.fields[2],0,3), [[5,5],[5,15],[10,5]]);
  assert.deepEqual(shapeProducts(s).map(f=>f.exclude), [[],[[10]],[[5,10]],[[15,5,15]]]);
  const changed = {...s, groups:[{id:1, ranks:[2], values:[10,20,5]}]};
  assert.deepEqual(shapeProducts(changed)[0].exclude, [[5,10],[5,20]]);
  assert.equal(planShapes(changed).shapes,7);
  const empty = {...s, groups:[{...shared,ranks:[1]}], excluded:["5","10","15"]};
  assert.equal(planShapes(empty).fields[0].total,3);
  assert.equal(planShapes(empty).fields[0].count,0);
  assert.deepEqual(shapeProducts(empty),[]);
});

test("pages skip only excluded positions, including consecutive omissions", () => {
  for (const rank of [1,2,3]) {
    const lengths = [8, 10, 4, 2, 6];
    const field = rankPlan(rank,[lengths],[]);
    const shapes = Array.from({length:field.total}, (_,i) => field.shapeAt(i));
    const included = shapes.filter((_,i) => i % 4 > 1);
    const filtered = rankPlan(rank,[lengths],shapes.filter((_,i) => i % 4 <= 1).map(v=>v.join("×")).reverse());
    assert.equal(filtered.count, included.length);
    for (let i = 0; i <= included.length; i++)
      assert.deepEqual(includedShapes(filtered,i,5),included.slice(i,i+5));
  }
});

test("large sweeps allow direct access to the last shapes and compact export", () => {
  const s = {...example, groups:[range(1,[3],"1",String(maxValues),"1")], excluded:["1×2×3"]};
  const [volume] = planShapes(s).fields;
  assert.equal(volume.total, maxValues ** 3);
  assert.deepEqual(includedShapes(volume,volume.count-2,3),
    [[maxValues,maxValues,maxValues-1],[maxValues,maxValues,maxValues]]);
  assert.ok(JSON.stringify(shapeProducts(s)).length < 5000);
});

test("drafts retain the original endpoint, even if the step misses it", () => {
  const saved = {...example, groups:[range(2,[2,3],"5","30","2"), {id:1,ranks:[1],values:[2,3]}]};
  assert.equal(saved.groups[0].values.at(-1),29);
  assert.deepEqual(restoreShapes(JSON.stringify(saved)), saved);
  assert.equal(restoreShapes("invalid"), null);
  assert.equal(restoreShapes(JSON.stringify({...example, groups:[{id:1,ranks:[1],values:[-1]}]})), null);
  assert.equal(restoreShapes(JSON.stringify({...example, groups:[{id:1,ranks:[1],values:[1],bounds:["1","5","1"]}]})), null);
});

test("Shape input accepts positive integer lists and inclusive ranges with bounded expansion", () => {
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
