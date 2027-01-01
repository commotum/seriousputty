import assert from "node:assert/strict";
import test from "node:test";
import {
  axesLabel, boundaryLabel, dimensionError, initialSpace, policies, resolveBoundaries,
  restoreSpace, spacePlan, specification, startBoundary,
} from "../../bench/space.ts";

const constant = value => ({policy: "constant", value});
const boundaries = policies.map(policy => policy === "constant" ? constant(1) : {policy});

test("axes and boundaries can be selected in either order", () => {
  assert.deepEqual(initialSpace, {axes:[], boundaries:[]});
  assert.deepEqual(spacePlan(initialSpace), {fields:[], count:0});
  assert.equal(spacePlan({...initialSpace, boundaries}).count, 0);
  const plane = {...initialSpace, axes:[2]};
  assert.deepEqual(spacePlan(plane), {fields:[{axes:2, boundaries:[]}], count:0});
  assert.deepEqual(specification(plane).spaces, []);
  assert.equal(spacePlan({...plane, boundaries}).count, 5);
});

test("PE's four domains and three boundary choices yield ten spaces, independent of seed sizes", () => {
  const selected = [constant(0), {policy:"wrap"}, {policy:"reflect"}];
  const space = {axes:[0,1,2,3], boundaries:selected};
  assert.deepEqual(specification(space), {
    schema: "seriousputty.space.v3", count:10, spaces:[
      {coordinates:"cartesian", spatial_ndim:0, boundaries:[null]},
      ...[1,2,3].map(spatial_ndim => ({coordinates:"cartesian", spatial_ndim, boundaries:selected})),
    ],
  });
  assert.equal(spacePlan(space).count,10);
  assert.deepEqual(specification({...space, boundaries:[]}).spaces, [
    {coordinates:"cartesian", spatial_ndim:0, boundaries:[null]},
  ]);
});

test("a vertex ID and a Cartesian index enumerate different spaces", () => {
  const space = {axes:["v",1], boundaries:[{policy:"wrap"}]};
  assert.deepEqual(specification(space).spaces, [
    {coordinates:"relational", spatial_ndim:1, boundaries:[null]},
    {coordinates:"cartesian", spatial_ndim:1, boundaries:space.boundaries},
  ]);
  assert.equal(spacePlan({axes:["v"],boundaries:[]}).count,1);
  const spec = specification({...space, boundaries:[...boundaries,constant(-3)]});
  assert.deepEqual(spec.spaces[0].boundaries, [constant(1),constant(-3)]);
  assert.deepEqual(spec.spaces[1].boundaries, [...boundaries,constant(-3)]);
  assert.equal(spec.count,8);
});

test("custom ranks use the same integer as presets, with no allocation per axis", () => {
  for (const text of ["", " ", "-1", "1.5", "1e2", "three", "9007199254740992"])
    assert.match(dimensionError(text,[]), /whole number/);
  for (const text of ["0", " 1 ", "2", "3", "4", "9007199254740991"])
    assert.equal(dimensionError(text, ["v"]), undefined);
  assert.match(dimensionError("01", [1]), /already selected/);
  assert.equal(dimensionError("1", [1], 1), undefined);
  assert.equal(axesLabel(0), "T + 0D");
  assert.equal(axesLabel("v"), "T + V");
  const {count, spaces} = specification({axes:[17,0,17,2,Number.MAX_SAFE_INTEGER], boundaries});
  assert.equal(count,16);
  assert.deepEqual(spaces.map(s => s.spatial_ndim), [17,0,2,Number.MAX_SAFE_INTEGER]);
});

test("restore validates ranks and boundaries, retaining selection order", () => {
  const saved = {axes:[3,"v",1,0,9], boundaries};
  assert.deepEqual(restoreSpace(JSON.stringify(saved)),saved);
  assert.deepEqual(restoreSpace(JSON.stringify({axes:[...saved.axes,0],boundaries:[...boundaries,constant(1)]})),saved);
  for (const bad of [null, {}, {groups:[],excluded:[],boundaries}, {axes:["1"],boundaries},
    {axes:[-1],boundaries}, {axes:[null],boundaries}, {axes:[1.5],boundaries},
    {axes:[1],boundaries:[{policy:"other"}]}, {axes:[0],boundaries:[constant("3")]}])
    assert.equal(restoreSpace(JSON.stringify(bad)),null);
  assert.equal(restoreSpace("invalid"),null);
});

test("each constant and boundary policy gets its own slot, space and export entry", () => {
  assert.deepEqual(boundaries.map(boundaryLabel), ["Constant 1", "Wrap", "Edge", "Reflect", "Symmetric"]);
  const {items} = resolveBoundaries({...startBoundary([]), input:"0, 1, 2, 1"});
  assert.deepEqual(items, [constant(0), constant(1), constant(2)]);
  assert.deepEqual(resolveBoundaries({...startBoundary([]), input:"0, 1, 2, "}).items, items);
  const s = {axes:[0,1,2,3], boundaries: [...items, {policy:"symmetric"}, {policy:"reflect"}]};
  const spec = specification(s);
  assert.equal(spec.count,16);
  assert.deepEqual(spec.spaces[0].boundaries, [null]);
  for (const field of spec.spaces.slice(1)) assert.deepEqual(field.boundaries, s.boundaries);
  assert.deepEqual(restoreSpace(JSON.stringify(s)), s);
  assert.deepEqual(specification({...s, boundaries: [...s.boundaries,constant(2),{policy:"reflect"}]}), spec);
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
