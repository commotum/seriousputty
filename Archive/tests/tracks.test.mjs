import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bitAt, trackBits } from "../web/tracks.js";

import { cameraBasis, softwareRenderer, voxelMesh } from "../web/voxel-scene.js";

function world(dataset) {
  return JSON.parse(readFileSync(new URL("../web/data/" + dataset + ".json", import.meta.url)));
}
for (const [dataset, counts] of Object.entries({
  "0d-lagcounts": [1024], "1d-dyadrads": [492, 988], "3d-dyadaxes": [502, 1136],
})) {
  test(dataset + " contains every native seed and decodes all time steps in Ankos order", () => {
    const data = world(dataset);
    assert.equal(new Set(data.specimens.map(s => s.id)).size, data.specimens.length);
    for (const [i, [width, layout]] of Object.entries(data.shapes).entries()) {
      const seeds = data.specimens.filter(s => s.sourceWidth === Number(width));
      assert.equal(seeds.length, counts[i]);
      const hash = createHash("sha256");
      const unique = new Set();
      const volume = layout.shape.reduce((a, b) => a * b, 1);
      for (const [index, seed] of seeds.entries()) {
        assert.equal(index, seed.catalogIndex);
        const bytes = trackBits(seed);
        const length = volume * layout.frameCount;
        assert.equal(bytes.length, Math.ceil(length / 8));
        const bits = Buffer.alloc(length);
        for (let k = 0; k < length; k++) bits[k] = bitAt(bytes, k);
        hash.update(bits);
        const initial = bits.subarray(0, layout.shape.length ? volume : layout.prefix).join("");
        unique.add(initial);
        if (!layout.shape.length) {
          assert.equal(initial, seed.name);
          assert.ok(seed.episode);
        }
      }
      assert.equal(unique.size, seeds.length);
      assert.equal(hash.digest("hex"), layout.rolloutSha256);
    }
  });
}

test("the four raster colors match independent orthographic ray–cube intersections", () => {
  const palette = ["1b1d1b","d8d8ce","bfc0b6","a5a69d"];
  const n = 5, resolution = 80, shape = [n,n,n];
  const bytes = new Uint8Array(Math.ceil(4*n**3/8));
  const states = [[],[],[],[]];
  for (let t=0; t<states.length; t++) {
    for (let x=0; x<n; x++) for (let y=0; y<n; y++) for (let z=0; z<n; z++) {
      const active = t === 1 || (t === 2 && (x+y+z)%2 === 0) || (t === 3 && x === 1 && y === 4 && z === 2);
      if (!active) continue;
      states[t].push([x,y,z]);
      const i = ((t*n+x)*n+y)*n+z;
      bytes[i>>>3] |= 1 << (i&7);
    }
  }
  const ctx = {
    createImageData(w,h) { return {data:new Uint8ClampedArray(w*h*4)}; },
    putImageData(image) { this.bytes = image.data; },
  };
  const renderer = softwareRenderer({width:resolution,height:resolution,getContext:()=>ctx});
  const unit = resolution*0.82/14;
  for (const [t,cubes] of states.entries()) {
    renderer.setMesh(voxelMesh(bytes,t,shape));
    renderer.draw(cameraBasis(),unit*Math.sqrt(1.5));
    for (let row=0; row<resolution; row++) for (let col=0; col<resolution; col++) {
      const across = (col+0.5-resolution/2) / (Math.sqrt(3)*unit);
      const down = (row+0.5-resolution/2) / unit;
      const a = down+across, b = down-across;
      // A ray through this pixel has x = a + depth, y = b + depth, z = depth.
      let nearest = -Infinity, material = 0;
      for (const [x,y,z] of cubes) {
        const enter = Math.max(x-a,y-b,z);
        const exit = Math.min(x+1-a,y+1-b,z+1);
        if (exit <= enter || exit <= nearest) continue;
        nearest = exit;
        material = exit === z+1 ? 1 : exit === y+1-b ? 2 : 3;
      }
      const pixel = (row*resolution+col)*4;
      assert.equal(Buffer.from(ctx.bytes.subarray(pixel,pixel+3)).toString("hex"),palette[material]);
      assert.equal(ctx.bytes[pixel+3],255);
    }
  }
});

test("voxel meshes contain each exposed boundary once in native frame coordinates", () => {
  const shape = [2,1,1];
  // t=0 both adjacent voxels, t=1 only the second, t=2 empty.
  const bytes = Uint8Array.of(0b001011);
  const full = voxelMesh(bytes,0,shape);
  assert.equal(full.length,10);
  assert.ok(!full.some(f=>f.axis===0 && f.corners.every(p=>p[0]===0)));
  const half = voxelMesh(bytes,1,shape);
  assert.equal(half.length,6);
  assert.ok(half.every(f=>f.center[0]===0.5));
  assert.deepEqual(voxelMesh(bytes,2,shape),[]);
});
