import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createHash } from "node:crypto";
import { bit, framesFor, inspect } from "../web/grid.js";

const data = JSON.parse(
  readFileSync(new URL("../web/data/dyadaxes.json", import.meta.url), "utf8")
);

test("the browser's lookup explains every exported transition, including edge cells", () => {
  for (const specimen of data.specimens.filter(seed => seed.grids)) {
    for (const [size, tracks] of Object.entries(specimen.grids)) {
      const n = Number(size);
      const initial = tracks[specimen.originalRule][0];
      for (const [rule, frames] of Object.entries(tracks)) {
        assert.deepEqual(frames[0], initial);
        assert.equal(frames.length, data.shapes[size].frameCount);
        for (let t = 0; t < frames.length - 1; t++) {
          for (let r = 0; r < n; r++) {
            for (let c = 0; c < n; c++) {
              const result = inspect(frames[t], r, c, Number(rule)).result;
              assert.equal(result, bit(frames[t + 1], r, c));
            }
          }
        }
      }
    }
  }
});


test("both complete structured catalogs reproduce Ankos frame for frame", () => {
  assert.equal(new Set(data.specimens.map(s => s.id)).size, data.specimens.length);
  for (const [width, count] of [[11, 402], [15, 678]]) {
    const seeds = data.specimens
      .filter(s => s.family === "structured" && s.sourceWidth === width)
      .sort((a,b) => a.catalogIndex - b.catalogIndex);
    assert.equal(seeds.length, count);
    assert.equal(data.catalog[width].count, count);
    const initialStates = new Set();
    const hash = createHash("sha256");
    for (const [index, seed] of seeds.entries()) {
      assert.equal(seed.catalogIndex, index);
      const frames = framesFor(seed, width, seed.originalRule, data.shapes[width].frameCount);
      const buffer = Buffer.alloc(frames.length * width * 2);
      let offset = 0;
      for (const frame of frames) {
        assert.equal(frame.length, width);
        for (const row of frame) {
          buffer.writeUInt16LE(row, offset);
          offset += 2;
        }
      }
      hash.update(buffer);
      initialStates.add(frames[0].join(","));
    }
    assert.equal(initialStates.size, count);
    assert.equal(hash.digest("hex"), data.catalog[width].rolloutSha256);
  }
});

test("on-demand replay matches the recorded samples for alternate shapes and rules", () => {
  for (const seed of data.specimens.filter(s => s.grids)) {
    for (const [size, tracks] of Object.entries(seed.grids)) {
      const width = Number(size);
      const reference = {initialStates:{[width]:tracks[seed.originalRule][0]}};
      for (const [rule, frames] of Object.entries(tracks)) {
        assert.deepEqual(framesFor(reference, width, Number(rule), frames.length), frames);
      }
    }
  }
});
