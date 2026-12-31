import assert from "node:assert/strict";
import test from "node:test";
import {
  boundaries, initialSpace, maxValues, parseValues, rangeValues, spacePlan, specification,
} from "../../bench/space.ts";

test("Bench counts a scalar once and applies spatial boundaries per shape", () => {
  const plan = spacePlan(initialSpace);
  assert.deepEqual(plan.fields.map(f => f.count), [1, 3, 6, 3]);
  assert.equal(plan.shapes, 13);
  assert.equal(plan.environments, 37);
  assert.deepEqual(plan.fields[0].shapeAt(0), []);
  assert.deepEqual(plan.fields[0].policies, [null]);
  assert.equal(spacePlan({...initialSpace, ranks: []}).environments, 0);
  assert.equal(spacePlan({...initialSpace, boundaries: []}).environments, 1);
  assert.equal(spacePlan({...initialSpace, ranks: [1, 2, 3]}).environments, 36);
});

test("Bench keeps axis order, restores lists on unlink and applies only relevant exclusions", () => {
  const s = structuredClone(initialSpace);
  const shape = s.sizes[2];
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
  const s = structuredClone(initialSpace);
  const volume = () => spacePlan(s).fields[3];
  assert.deepEqual(volume().shapeAt(1), [10, 10, 10]);
  s.sizes[3].links = [false, true];
  assert.equal(volume().total, 9);
  assert.deepEqual(volume().shapeAt(1), [5, 10, 10]);
  s.sizes[3].links = [false, false];
  assert.equal(volume().environments, 81);
  const values = rangeValues("1", String(maxValues), "1");
  s.sizes[3].axes = [values, values, values];
  assert.equal(volume().total, maxValues ** 3);
  assert.deepEqual(volume().shapeAt(volume().total - 2), [maxValues, maxValues, maxValues - 1]);
});

test("Bench exports active ranks, grouped axes and policies including strict reads", () => {
  const s = {...initialSpace, ranks: [0, 3], boundaries, fixed: 1};
  const spec = specification(s);
  assert.equal(spec.environments, 16);
  assert.deepEqual(spec.spaces[0].sizes, []);
  assert.deepEqual(spec.spaces[1].axes, ["t", "x", "y", "z"]);
  assert.deepEqual(spec.spaces[1].sizes, [{axes: ["x", "y", "z"], values: [5, 10, 15]}]);
  assert.deepEqual(spec.spaces[1].boundaries, [
    {policy: "fixed", value: 1}, {policy: "periodic"}, {policy: "reflective"}, {policy: "clamp"}, null,
  ]);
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
