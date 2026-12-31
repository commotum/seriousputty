import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {arranged, catalogURL, datasets, gridWorld, groupPatterns, parseRoute, seedEntries, preferredSeed, valueOf, variantControls} from "../web/catalog.js";

const expected = {"0d-lagcounts":[1,1024], "1d-dyadrads":[5,1480], [gridWorld]:[13,1080], "3d-dyadaxes":[14,1638]};
for (const id of Object.keys(datasets)) {
  const file = id === gridWorld ? "dyadaxes" : id;
  const data = JSON.parse(readFileSync(new URL("../web/data/" + file + ".json",import.meta.url)));
  test(id + " groups every seed exactly once and exposes reachable variants", () => {
    const groups = groupPatterns(data);
    const seeds = groups.flatMap(g => g.seeds);
    assert.deepEqual([groups.length,new Set(seeds.map(s => s.id)).size],expected[id]);
    for (const group of groups) {
      if (group.family === "temporal") {
        assert.equal(new Set(group.seeds.map(seed=>seed.name)).size,2**10);
        continue;
      }
      // A unique parameter tuple means the cascading controls can resolve every catalog entry.
      const tuples = group.seeds.map(s => JSON.stringify([s.sourceWidth,Object.entries(s.parameters).sort()]));
      assert.equal(new Set(tuples).size,group.count,group.name);
      const sample = preferredSeed(group.seeds);
      assert.equal(preferredSeed(group.seeds,sample).id,sample.id);
      for (const control of variantControls(group.seeds,sample)) {
        for (const v of control.values) {
          const pool = control.candidates.filter(s=>valueOf(s,control.key) === v);
          assert.equal(valueOf(preferredSeed(pool,sample),control.key),v);
        }
      }
    }
    assert.equal(arranged(groups,"count","")[0].count,Math.max(...groups.map(g=>g.count)));
    const sizes = Object.keys(data.shapes);
    assert.equal(sizes.flatMap(size=>groupPatterns(data,size).flatMap(g=>g.seeds)).length,seeds.length);
  });
}
test("routes retain filters, the selected instance, and legacy player addresses", () => {
  const state = {page:"seeds",world:gridWorld,pattern:"point",seed:"point",size:"11",order:"count",family:"subspace",via:"patterns"};
  assert.deepEqual(parseRoute(catalogURL(state)),state);
  assert.deepEqual(parseRoute("#player/diamond/15/90"),{page:"player",world:gridWorld,seed:"diamond",grid:"15",rule:"90",order:"family",family:"",size:"all",via:""});
  assert.equal(parseRoute("#seeds").world,gridWorld);
});

test("Index is the default; Scroll round-trips with selections and old comparison bookmarks", () => {
  for (const path of ["#worlds","#patterns/point","#seeds/1d-dyadrads/line","#seeds/3d-dyadaxes/cube"]) {
    assert.equal(catalogURL(parseRoute(path)),path);
    assert.equal(catalogURL(parseRoute(path+"?view=scroll")),path+"?view=scroll");
  }
  const selected = "#seeds/3d-dyadaxes/cube?size=7&seed=7-521";
  assert.equal(catalogURL(parseRoute(selected+"&view=compare")),selected+"&view=scroll");
  assert.equal(catalogURL(parseRoute(selected+"&view=section")),selected);
});

test("flat index includes every structured seed once and keeps concrete seed links in either view", () => {
  const worlds = Object.keys(datasets).map(id => JSON.parse(readFileSync(new URL(
    "../web/data/" + (id === gridWorld ? "dyadaxes" : id) + ".json",import.meta.url))));
  const entries = seedEntries(worlds);
  assert.equal(entries.length,5222);
  assert.equal(new Set(entries.map(entry => entry.id)).size,5222);
  assert.deepEqual(entries.slice(0,4).map(e => e.world.dataset),Object.keys(datasets));
  for (const world of worlds) {
    const native = world.specimens.filter(seed => seed.pattern);
    assert.deepEqual(entries.filter(e => e.world === world).map(e => e.seed.id),native.map(s => s.id));
    for (const size of Object.keys(world.shapes)) {
      const scoped = native.filter(s => String(s.sourceWidth) === size);
      assert.deepEqual(seedEntries([world],{size}).map(e => e.seed),scoped);
    }
  }
  const points = seedEntries([worlds[1]],{size:"123",pattern:"point"});
  assert.ok(points.some(e => e.seed.id === "123-61") && points.some(e => e.seed.id === "123-62"));
  for (const page of ["worlds","patterns","seeds"]) {
    const world = page === "seeds" ? worlds[1].dataset : undefined;
    const seed = world ? "123-61" : worlds[1].dataset + ":123-61";
    assert.equal(parseRoute(catalogURL({page,world,seed,view:"scroll"})).seed,seed);
  }
});
