// Same cells and random streams for both pigment histories and the re-growth arms.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const load = (path) =>
  readFileSync(new URL("../morphogenesis/volume/" + path, import.meta.url));
const scenes = JSON.parse(load("scenes.json"));
for (const name in scenes) {
  assert.equal(load(name + "/bank.bin").length, 26416);
  if (name !== "bunny") {
    assert.equal(load(name + "/pigment.bin").length, 16000);
    assert.equal(load(name + "/chroma.bin").length, 36537);
  }
}
const api = new WebAssembly.Instance(
  new WebAssembly.Module(load("growth.wasm")),
  {
    wasi_snapshot_preview1: {
      fd_close: () => 8,
      fd_seek: () => 8,
      fd_write: () => 8,
    },
  },
).exports;
api._initialize();
const mem = (ptr, n) => new Uint8Array(api.memory.buffer, ptr, n);
const at = (k, n, step) => mem(api.positions() + 52 * k * step, n * 52);
function stats(k, step, n, slot) {
  const rgba = mem(api.pigments() + 8 * k * step, n * 8);
  let sum = 0,
    sq = 0;
  for (let i = 0; i < n; i++) {
    const value = rgba[8 * i + slot] / 255;
    sum += value;
    sq += value * value;
  }
  return Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2));
}
mem(api.coefficients(), 26416).set(load("lego/bank.bin"));
mem(api.decoder(), 16000).set(load("lego/pigment.bin"));
mem(api.opticsRule(), 36537).set(load("lego/chroma.bin"));
assert.equal(api.develop(25001, 2), 0);
const n = new Int32Array(api.memory.buffer, api.report(), 97)[96];
assert.equal(n, 4091);
const colors = (step, stride, count) =>
  mem(api.localColors() + 6 * step * stride, 6 * count);
const mature = colors(96, 4096, n);
const legacy = mem(api.pigments() + 8 * 96 * 4096, 8 * n);
let difference = 0,
  exchange = 0;
for (let i = 0; i < n; i++)
  for (let c = 0; c < 3; c++) {
    difference += Math.abs(mature[6 * i + c] - legacy[8 * i + c]);
    exchange += Math.abs(mature[6 * i + c] - mature[6 * i + c + 3]);
  }
assert(difference > n * 3 * 10);
assert(exchange > n * 3 * 10);
assert(stats(96, 4096, n, 3) > 0.4);
assert(stats(96, 4096, n, 7) < 0.01);
const last = () => new Int32Array(api.memory.buffer, api.report(), 291)[288];
mem(api.excision(), n).fill(0);
assert.equal(api.intervene(1, 0, 0), 0);
const uncut = at(96, last(), 8300).slice();
const controlColors = colors(96, 8300, last()).slice();
assert.equal(api.intervene(1, 0, 1), 0);
assert.equal(stats(0, 8300, n, 3), 0);
assert(colors(0, 8300, n).every((x) => x === 115));
let error = 0;
const restored = colors(96, 8300, last());
for (let k = 0; k < restored.length; k++)
  if (k % 6 < 3) error += Math.abs(restored[k] - controlColors[k]);
assert(error / (3 * last() * 255) < 0.03);
assert(stats(96, 8300, last(), 3) > 0.3);
assert.deepEqual(at(96, last(), 8300), uncut);
console.log(
  "V1.1 pigment mixing, bleach recovery and unaltered geometry passed.",
);
