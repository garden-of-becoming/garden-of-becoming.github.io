import { readFileSync as read } from "node:fs";
import { strict as assert } from "node:assert";
import { Colony } from "../morphogenesis/colony.js";
const asset = (name) =>
  read(new URL("../morphogenesis/data/" + name, import.meta.url));
const bank = asset("settings.bin");
const c = new Colony(
  asset("v5.wasm"),
  bank.buffer.slice(bank.byteOffset, bank.byteOffset + bank.byteLength),
);
const names = JSON.parse(asset("specimens.json"));
assert.equal(names.length, 62);
const rule = (i) => {
  const b = asset("rules/" + names[i].id + ".bin");
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
function transitions(t) {
  const f = c.frames[t],
    old = c.frames[t - 1];
  assert.equal(f.origin.length, f.n);
  for (let j = 0; j < f.n; j++) {
    const node = c.nodes[f.ids[j]],
      prev = old.ids[f.origin[j]];
    assert.equal(prev, node.born === t ? node.parent : node.id);
    if (node.born === t) {
      const split = c.division(node.parent, t);
      assert.equal(split.previous.ids[split.mother], node.parent);
      assert.equal(split.mother, f.origin[j]);
      assert.equal(
        split.frame.ids[split.first + 1],
        c.nodes[node.parent].children[1],
      );
      assert.equal(c.division(node.parent, t - 1), null);
    }
  }
}
const ids = process.argv.slice(2).map(Number);
function validate(t) {
  transitions(t);
  const frame = c.frames[t];
  assert.equal(new Set(frame.ids).size, frame.n);
  const active = new Set(frame.ids);
  assert.equal(c.census(t, 1).live[1], frame.n);
  for (let i = 1; i <= frame.total; i++) {
    const p = c.nodes[i];
    assert(p.born <= t);
    assert.equal(active.has(i), p.end > t);
    assert(i === 1 || c.nodes[p.parent].children.includes(i));
    if (p.end <= t && p.fate === "division") assert.equal(p.children.length, 2);
    assert(p.end >= p.born);
  }
}
for (const i of ids.length ? ids : names.map((_, i) => i)) {
  c.init(i, rule(i));
  for (let t = 1; t <= 160; t++) assert(c.advance());
  validate(160);
  const f160 = c.frames[160];
  const colors = Array.from(f160.ids, (_, j) => f160.values[j * 6 + 5]);
  assert(colors.every((h) => Number.isInteger(h) && h >= 0 && h <= 0xffffff));
  if (i === 0) {
    assert(new Set(colors).size > 20);
    for (let t = 1; t <= 160; t++) transitions(t);
  }
  assert(c.frames[160].n >= 100);
  console.log(i, names[i].id, c.frames[160].n);
  if (i > 2) continue;
  for (let t = 161; t <= 260; t++) assert(c.advance());
  const f = c.frames[240],
    hold = new Set();
  f.ids.forEach((id, j) => {
    if (f.values[j * 6] > f.x + 0.2) hold.add(j);
  });
  const other = f.values.filter((_, j) => !hold.has(Math.floor(j / 6)));
  assert(c.excise(240, hold));
  assert.deepEqual(other, c.frames[240].values);
  assert.equal(c.frames.length, 241);
  validate(240);
  validate(100);
  for (let t = 241; t <= 512; t++) assert(c.advance());
  validate(512);
  console.log("post", c.frames[512].n, "after", hold.size, "cuts");
  assert(c.frames[512].n > c.frames[240].n);
  assert(c.excise(280, new Set([0, 1, 2, 7])));
  validate(280);
  validate(241);
  assert(c.excise(210, new Set([0, 1, 2])));
  validate(210);
  assert(c.excise(210, new Set([3, 4, 5])));
  assert.deepEqual(
    c.injuries.map((a) => a.cut.length),
    [3, 3],
  );
  for (let t = 0; t < 60; t++) assert(c.advance());
  validate(270);
  assert.equal(c.asCSV(270).split("\n").length, c.frames[270].total + 2);
}

// A same-step excision must keep the original pair available for replay.
c.init(0, rule(0));
while (c.nodes[1].fate === "alive") assert(c.advance());
const split = c.nodes[1].end;
assert(c.excise(split, new Set([1])));
transitions(split);
assert.deepEqual(Array.from(c.division(1, split).frame.ids), [2, 3]);
assert.deepEqual(Array.from(c.frames[split].ids), [2]);
assert(c.advance());
transitions(split + 1);

for (const arm of [0, 1, 2, 3]) {
  c.init(0, rule(0), arm);
  for (let t = 1; t <= 96; t++) assert(c.advance());
  validate(96);
  if (arm < 3) assert.equal(c.frames[48].n, 1107);
  if (arm === 2) assert(c.frames.slice(49).every((f) => f.births === 0));
}
c.init(0, rule(0));
for (let t = 1; t <= 120; t++) assert(c.advance());
const intact = c.frames[120],
  past = c.frames[80];
assert(c.edit(80, new Set([1, 2, 4]), "bleach"));
assert.equal(c.frames[80].values[11], 0xffffff);
assert.deepEqual(c.frames[80].ids, past.ids);
assert(c.edit(80, new Set(), "exchange", false));
for (let t = 81; t <= 110; t++) assert(c.advance());
assert(!c.frames[110].transmit);
assert(c.edit(90, new Set(), "exchange", true));
assert(c.frames[90].transmit);
assert(c.edit(60, new Set(), "exchange", true));
for (let t = 61; t <= 120; t++) assert(c.advance());
assert.deepEqual(c.frames[120], intact);
console.log(
  "V5 scenarios, bleaching, exchange and exact branch replay passed.",
);
