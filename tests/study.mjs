import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Tissue } from "../morphogenesis/v1/tissue.js";
import { paintTissue } from "../morphogenesis/v1/pigment.js";

const asset = (name) =>
  readFileSync(new URL("../morphogenesis/" + name, import.meta.url));
const html = asset("index.html").toString();
const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g), (m) => m[1]);
assert.equal(new Set(ids).size, ids.length);
assert.ok(
  ids.indexOf("experiment") >= 0 &&
    ids.indexOf("experiment") < ids.indexOf("volume"),
);
for (const [id, state] of Object.entries({
  gaussian: true,
  particles: false,
  trails: false,
  divisions: false,
})) {
  assert.match(
    html,
    new RegExp('id="' + id + '"[^>]*aria-pressed="' + state + '"'),
  );
}
const bytes = (file) => Uint8Array.from(asset("v1/data/" + file)).buffer;
const colony = new Tissue(bytes("v1.wasm"), bytes("settings.bin"));
colony.init(0, bytes("rules/lizard.bin"));
for (let i = 0; i < 320; ++i) assert(colony.advance());
const f = colony.frames[320];
assert.equal(f.n, 4070);
const rgb = new Set(Array.from(f.ids, (_, j) => f.values[6 * j + 5]));
assert.equal(rgb.size, 1511);
const original = f.values.slice();

// Exercise the actual pixel accumulator with a small in-memory canvas.
let rgba;
const pixels = {
  createImageData(w, h) {
    return { data: new Uint8ClampedArray(w * h * 4) };
  },
  putImageData(im) {
    rgba = im.data.slice();
  },
};
globalThis.document = { createElement: () => ({ getContext: () => pixels }) };
const ctx = {
  canvas: { width: 401, height: 401 },
  getTransform: () => ({ a: 1 }),
  save() {},
  resetTransform() {},
  drawImage() {},
  restore() {},
};
function raster(frame) {
  paintTissue(ctx, frame, null, 1, 200.5, 200.5, 170);
  return rgba;
}
function pixel(x) {
  return Array.from(
    rgba.subarray((200 * 401 + x) * 4, (200 * 401 + x) * 4 + 4),
  );
}
raster({ t: 320, n: 1, values: [0, 0, 0, 0, 0, 0x1c5bd7] });
assert.deepEqual(pixel(200).slice(0, 3), [28, 91, 215]);
assert.deepEqual(pixel(197), pixel(203));
assert(pixel(200)[3] > pixel(201)[3] && pixel(201)[3] > pixel(203)[3]);
const out = raster(f);
assert.deepEqual(f.values, original);
assert.equal(out.length, 401 * 401 * 4);
const tones = new Set();
for (let i = 0; i < out.length; i += 4)
  if (out[i + 3] > 200)
    tones.add(out[i] * 65536 + out[i + 1] * 256 + out[i + 2]);
assert(tones.size > 1000);
console.log("Unified study defaults and full-color Gaussian rendering passed.");
