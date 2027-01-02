// Same cells and random streams for both pigment histories and the re-growth arms.
import assert from "node:assert/strict";
import { Pedigree } from "../morphogenesis/volume/lineage.js";
import { readFileSync } from "node:fs";
const load = (path) =>
  readFileSync(new URL("../morphogenesis/volume/" + path, import.meta.url));
const scenes = JSON.parse(load("scenes.json"));
for (const name in scenes) {
  assert.equal(load(name + "/bank.bin").length, 26416);
  if (name !== "bunny") {
    assert.equal(load(name + "/pigment.bin").length, 16000);
    assert.equal(load(name + "/chroma.bin").length, 36537);
    assert.equal(load(name + "/display.bin").length, 4091 * 28);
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
// The observer records all events, including divisions skipped by playback.
function verifyHistory(repair) {
  const rows = new Uint32Array(
    api.memory.buffer,
    api.lineage(),
    5 * api.lineageCount(),
  ).slice();
  const tree = new Pedigree(rows, repair ? 576 : 384);
  const stride = repair ? 8300 : 4096;
  const log = new Int32Array(
    api.memory.buffer,
    api.report(),
    repair ? 291 : 97,
  );
  for (let k = 0; k <= 96; k++) {
    const t = repair ? 384 + 2 * k : 4 * k;
    const count = log[repair ? 3 * k : k];
    const ids = new Uint32Array(
      api.memory.buffer,
      api.cellIds() + 4 * k * stride,
      count,
    );
    assert.equal(new Set(ids).size, count);
    assert.equal(tree.census(t, 1).live[1], count);
    for (const id of ids) {
      const node = tree.nodes[id];
      assert(node.born <= t && node.end > t);
    }
  }
  for (const node of tree.nodes.slice(1)) {
    if (node.fate === "division") {
      assert.equal(node.children.length, 2);
      for (const id of node.children)
        assert.equal(tree.nodes[id].born, node.end);
    }
    if (node.bud) {
      const parent = tree.nodes[node.parent];
      assert(
        node.born > 384 && parent.born < node.born && parent.end > node.born,
      );
    }
  }
  assert.equal(
    tree.csv(0),
    "id,parent,generation,born,end,fate,origin\n1,,0,0,,alive,founder\n",
  );
  return tree;
}
const original = verifyHistory(false);
assert.equal(original.nodes.length, 8192);
assert.equal(original.nodes.filter((n) => n?.fate === "death").length, 5);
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
const uncutCov = mem(api.tensors() + 24 * 96 * 8300, last() * 24).slice();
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
assert.deepEqual(mem(api.tensors() + 24 * 96 * 8300, last() * 24), uncutCov);
console.log(
  "V1.2 pigment mixing, bleach recovery and unaltered geometry passed.",
);

// Reconstruct all six covariance components from the actual 3DGS PLY records.
const renderer = new WebAssembly.Instance(
  new WebAssembly.Module(load("splat.wasm")),
  {
    wasi_snapshot_preview1: {
      fd_close: () => 8,
      fd_seek: () => 8,
      fd_write: () => 8,
    },
  },
).exports;
renderer._initialize();
function verifyGeometry(k, stride, count, original) {
  const coords = at(k, count, stride);
  const shape = mem(api.tensors() + 24 * k * stride, 24 * count);
  const copy = (ptr, src) =>
    new Uint8Array(renderer.memory.buffer, ptr, src.length).set(src);
  copy(renderer.reserveCells(count), coords);
  copy(renderer.reserveTensors(count), shape);
  renderer.prepare();

  const spec = [0, original, 1, -3, 0, 0];
  renderer.render(180, 180, 90, 90, 70, 0.1, 0.2, ...spec);
  assert.equal(renderer.rendered(), count);
  const solid = renderer.solid(
    180,
    180,
    90,
    90,
    70,
    0.1,
    0.2,
    original,
    1,
    -3,
    0,
  );
  assert(
    new Uint8Array(renderer.memory.buffer, solid, 180 * 180 * 4).some(
      (x) => x > 0,
    ),
  );
  assert.equal(renderer.exportCloud(...spec), count);
  const data = new Float32Array(
    renderer.memory.buffer,
    renderer.vertexData(),
    count * 62,
  );
  const cov = new Float32Array(shape.buffer, shape.byteOffset, count * 6);
  for (let j = 0; j < count; j++) {
    const p = data.subarray(62 * j, 62 * (j + 1));
    const [w, x, y, z] = p.subarray(58, 62);
    const r = [
      [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
      [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
      [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
    ];
    let u = 0;
    for (const [a, b] of [
      [0, 0],
      [1, 1],
      [2, 2],
      [0, 1],
      [0, 2],
      [1, 2],
    ]) {
      const value = r[a].reduce(
        (s, c, d) => s + c * r[b][d] * Math.exp(2 * p[55 + d]),
        0,
      );
      assert(
        Math.abs(value - cov[6 * j + u++]) < 1e-8,
        "Exported axes must match live shape",
      );
    }
  }
}
verifyGeometry(96, 8300, last(), 0);
const display = load("lego/display.bin");
const look = renderer.reserveLook(display.length);
new Uint8Array(renderer.memory.buffer, look, display.length).set(display);
assert.equal(renderer.setLook(), 0);
verifyGeometry(96, 8300, last(), 1);
const cut = mem(api.excision(), n);
for (let i = 0; i < n; i++) cut[i] = +(i % 5 === 0);
assert.equal(api.intervene(1, 0, 0), 0);
assert(new Int32Array(api.memory.buffer, api.report(), 291)[290] > 0);
verifyGeometry(96, 8300, last(), 1);
const repaired = verifyHistory(true);
assert.equal(
  repaired.nodes.filter((n) => n?.fate === "cut").length,
  Math.ceil(n / 5),
);
assert.equal(
  repaired.nodes.filter((n) => n?.bud).length,
  new Int32Array(api.memory.buffer, api.report(), 291)[290],
);
assert.equal(repaired.csv(380), original.csv(380));
assert(!repaired.csv(384).includes(",bud\n"));
console.log("3D fission, death, excision, buds and all 194 censuses passed.");
console.log("V1.2 splats, solid ellipsoids and covariance export passed.");
