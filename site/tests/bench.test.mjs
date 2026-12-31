import assert from "node:assert/strict";
import test from "node:test";
import {
  boundaryLabel, emptySchedule, includedShapes, initialSpace, maxValues, parseValues, policies, rangeValues,
  resolveBoundaries, restoreSpace, spacePlan, specification, startBoundary,
} from "../../bench/space.ts";

const constant = value => ({policy: "constant", value});
const boundaries = policies.map(policy => policy === "constant" ? constant(1) : {policy});

test("a new space has no selections or implicit lengths", () => {
  assert.deepEqual(initialSpace.ranks, []);
  assert.deepEqual(initialSpace.boundaries, []);
  assert.deepEqual(spacePlan(initialSpace), { fields: [], shapes: 0, environments: 0 });
  assert.deepEqual(specification(initialSpace).spaces, []);
  const plan = spacePlan({...initialSpace, ranks:[1, 2, 3], boundaries});
  assert.equal(plan.shapes, 0);
  assert.equal(plan.environments, 0);
  assert.deepEqual(initialSpace.sizes, {1:[], 2:[], 3:[]});
});

test("spatial environments require lengths and a boundary while a scalar needs only rank", () => {
  const s = structuredClone(initialSpace);
  s.ranks = [2];
  s.sizes[2].push(emptySchedule(2));
  s.sizes[2][0].axes = [[5, 10], []];
  assert.equal(spacePlan(s).shapes, 0);
  s.sizes[2][0].links = [true];
  assert.equal(spacePlan(s).shapes, 2);
  assert.equal(spacePlan(s).environments, 0);
  s.boundaries = [{policy:"wrap"}];
  assert.equal(spacePlan(s).environments, 2);
  assert.equal(spacePlan({...initialSpace, ranks:[0]}).environments, 1);
});

const example = {
  ranks: [0, 1, 2, 3],
  boundaries: [constant(0), {policy:"wrap"}, {policy:"reflect"}],
  sizes: {
    1: [{ axes: [[5, 10, 15]], links: [], excluded: [] }],
    2: [{ axes: [[5, 10], [5, 10, 15]], links: [false], excluded: [] }],
    3: [{ axes: [[5, 10, 15], [5, 10, 15], [5, 10, 15]], links: [true, true], excluded: [] }],
  },
};

test("Bench counts a scalar once and applies spatial boundaries per shape", () => {
  const plan = spacePlan(example);
  assert.deepEqual(plan.fields.map(f => f.count), [1, 3, 6, 3]);
  assert.equal(plan.shapes, 13);
  assert.equal(plan.environments, 37);
  assert.deepEqual(plan.fields[0].shapeAt(0), []);
  assert.deepEqual(plan.fields[0].policies, [null]);
  assert.equal(spacePlan({...example, ranks: []}).environments, 0);
  assert.equal(spacePlan({...example, boundaries: []}).environments, 1);
  assert.equal(spacePlan({...example, ranks: [1, 2, 3]}).environments, 36);
});

test("Bench keeps axis order, restores lists on unlink and applies only relevant exclusions", () => {
  const s = structuredClone(example);
  const shape = s.sizes[2][0];
  const rectangles = () => spacePlan(s).fields[2];
  assert.deepEqual(rectangles().shapeAt(1), [5, 10]);
  assert.deepEqual(rectangles().shapeAt(3), [10, 5]);
  shape.excluded = ["5×10", "10×10", "7×20"];
  assert.equal(rectangles().count, 4);
  shape.links[0] = true;
  assert.equal(rectangles().count, 1);
  assert.deepEqual(specification(s).spaces[2].exclude, [[10, 10]]);
  shape.links[0] = false;
  assert.equal(rectangles().count, 4);
  assert.deepEqual(rectangles().shapeAt(5), [10, 15]);
});

test("Bench can sweep cubes, linked pairs or three independent axes without materializing the product", () => {
  const s = structuredClone(example);
  const volume = () => spacePlan(s).fields[3];
  assert.deepEqual(volume().shapeAt(1), [10, 10, 10]);
  s.sizes[3][0].links = [false, true];
  assert.equal(volume().total, 9);
  assert.deepEqual(volume().shapeAt(1), [5, 10, 10]);
  s.sizes[3][0].links = [false, false];
  assert.equal(volume().environments, 81);
  const values = rangeValues("1", String(maxValues), "1");
  s.sizes[3][0].axes = [values, values, values];
  assert.equal(volume().total, maxValues ** 3);
  assert.deepEqual(volume().shapeAt(volume().total - 2), [maxValues, maxValues, maxValues - 1]);
});

test("Bench exports five spatial policies and reserves null for scalars", () => {
  const s = {...example, ranks: [0, 3], boundaries};
  const spec = specification(s);
  assert.deepEqual(boundaries.map(boundaryLabel), ["Constant 1", "Wrap", "Edge", "Reflect", "Symmetric"]);
  assert.equal(spec.schema, "seriousputty.space.v2");
  assert.equal(spec.environments, 16);
  assert.deepEqual(spec.spaces[0].boundaries, [null]);
  assert.deepEqual(spec.spaces[0].sizes, []);
  assert.deepEqual(spec.spaces[1].axes, ["t", "x", "y", "z"]);
  assert.deepEqual(spec.spaces[1].sizes, [{axes: ["x", "y", "z"], values: [5, 10, 15]}]);
  assert.deepEqual(spec.spaces[1].boundaries, [
    {policy: "constant", value: 1}, {policy: "wrap"}, {policy: "edge"},
    {policy: "reflect"}, {policy: "symmetric"},
  ]);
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
  assert.equal(spec.environments, 12 * 4 + 1);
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

test("both older draft formats resume with the correct value", () => {
  const old = {ranks:example.ranks, sizes:example.sizes, fixed:1,
    boundaries:["Fixed", "Periodic", "Reflective", "Clamp", "Strict"]};
  assert.deepEqual(restoreSpace(JSON.stringify(old)), {...example,
    boundaries:[constant(1),{policy:"wrap"},{policy:"reflect"},{policy:"edge"}]});
  assert.deepEqual(restoreSpace(JSON.stringify({...example, constant:0,
    boundaries:["Constant","Wrap","Reflect"]})), example);
  assert.equal(restoreSpace("invalid"), null);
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

test("project galleries and Review page through included shapes only", () => {
  const s = structuredClone(initialSpace);
  s.ranks = [1];
  s.sizes[1].push(emptySchedule(1));
  s.sizes[1][0].axes = [rangeValues("1", "52", "1")];
  const field = () => spacePlan(s).fields[0];
  assert.deepEqual(includedShapes(field(), 48, 24), [[49],[50],[51],[52]]);
  s.sizes[1][0].excluded = ["1", "25", "26", "49", "52"];
  const visible = [...includedShapes(field(), 0, 24), ...includedShapes(field(), 24, 24)];
  assert.deepEqual(visible, s.sizes[1][0].axes[0].filter(n => !s.sizes[1][0].excluded.includes(String(n))).map(n => [n]));
  assert.equal(visible.length, field().count);
  assert.deepEqual(includedShapes(field(), 48, 24), []);
});

test("two schedules of one rank form a union, including their individual exclusions", () => {
  const s = structuredClone(example);
  s.ranks = [2];
  s.sizes[2] = [
    {axes:[[5,10,15],[]], links:[true], excluded:["5×5"]},
    {axes:[[5,10],[5,10]], links:[false], excluded:[]},
    {axes:[[10,15],[10,15]], links:[false], excluded:["15×10"]},
  ];
  const plan = spacePlan(s);
  assert.equal(plan.shapes, 6);
  assert.equal(plan.environments, 18);
  assert.deepEqual(plan.fields.map(f => f.count), [2,3,1]);
  assert.deepEqual(plan.fields.flatMap(f => includedShapes(f,0,20)),
    [[10,10],[15,15],[5,5],[5,10],[10,5],[10,15]]);
  assert.deepEqual(restoreSpace(JSON.stringify(s)), s);
  const old = {...s, sizes:{1:emptySchedule(1), 2:s.sizes[2][0], 3:emptySchedule(3)}};
  assert.deepEqual(restoreSpace(JSON.stringify(old)).sizes, {1:[],2:[s.sizes[2][0]],3:[]});
});

test("overlapping 3D schedules agree with enumerating small volumes for every axis linking", () => {
  const links = [[false,false],[true,false],[false,true],[true,true]];
  for (const a of links) for (const b of links) for (const c of links) {
    const s = structuredClone(initialSpace);
    s.ranks = [3];
    s.sizes[3] = [a,b,c].map((pair,i) => ({
      axes:[[1,2,i+3],[2,3],[2,3,4]], links:pair, excluded:[i === 0 ? "2×2×2" : "1×3×4"],
    }));
    const plan = spacePlan(s);
    const expected = new Set();
    for (const f of plan.fields) for (let i=0; i<f.total; i++) {
      const key=f.shapeAt(i).join("×");
      if (!f.excluded.has(key)) expected.add(key);
    }
    assert.equal(plan.shapes, expected.size);
    assert.deepEqual(plan.fields.flatMap(f => includedShapes(f,0,100).map(v=>v.join("×"))), [...expected]);
  }
});

test("large schedules count overlaps without allocating the Cartesian product", () => {
  const s = structuredClone(initialSpace);
  const values = rangeValues("1",String(maxValues),"1");
  s.ranks = [3];
  s.sizes[3] = [
    {axes:[values,values,values],links:[false,false],excluded:[]},
    {axes:[values,[],[]],links:[true,true],excluded:[]},
  ];
  const plan = spacePlan(s);
  assert.equal(plan.shapes, maxValues ** 3);
  assert.equal(specification(s).spaces.length, 1);
});
