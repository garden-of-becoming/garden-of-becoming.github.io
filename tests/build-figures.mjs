// Run with Node from the website checkout. The diagrams use the same browser
// seed and rules as the experiment. Only particle snapshots are exported.
import { readFileSync, writeFileSync } from "node:fs";
import { Colony } from "../morphogenesis/colony.js";
const file = (name) =>
  new URL("../morphogenesis/data/" + name, import.meta.url);
const bytes = (name) => Uint8Array.from(readFileSync(file(name))).buffer;
const colony = new Colony(bytes("v5.wasm"), bytes("settings.bin"));
function grow(to) {
  while (colony.frames.length <= to)
    if (!colony.advance()) throw Error("Growth ended");
  return colony.frames[to];
}
const samples = [];
function capture(f) {
  const row = Buffer.alloc(2 + f.n * 5);
  row.writeUInt16LE(f.n);
  for (let i = 0; i < f.n; ++i) {
    const rgb = f.values[i * 6 + 5],
      k = 2 + i * 5;
    for (let j = 0; j < 2; ++j)
      row[k + j] = Math.max(
        0,
        Math.min(255, Math.round(127.5 + (f.values[i * 6 + j] * 256) / 2.5)),
      );
    row[k + 2] = rgb >>> 16;
    row[k + 3] = rgb >>> 8;
    row[k + 4] = rgb;
  }
  samples.push(row);
}
colony.init(0, bytes("rules/lizard.bin"));
const tracks = [];
for (let t = 48; t <= 72; t++) {
  const { ids, values, pulse } = grow(t);
  const rows = [];
  for (let j = 0; j < ids.length; j++) {
    const x = values[6 * j],
      y = values[6 * j + 1];
    if (x < 0.25 || x > 0.79 || y < -0.045 || y > 0.25) continue;
    rows.push([
      ids[j],
      Math.round((x - 0.25) * 1e4),
      Math.round((0.25 - y) * 1e4),
      Math.round(pulse[j] * 1000),
    ]);
  }
  tracks.push(rows);
}
writeFileSync(file("migration.json"), JSON.stringify(tracks) + "\n");
const intact = grow(320);
capture(intact);
const remove = new Set();
for (let j = 0; j < intact.n; j++)
  if (intact.values[j * 6] > intact.x + 0.2) remove.add(j);
if (!colony.excise(320, remove)) throw Error("Cut failed");
capture(colony.frames[320]);
capture(grow(512));
for (const on of [true, false]) {
  colony.init(1, bytes("rules/butterfly.bin"));
  const f = grow(240);
  if (!on) colony.edit(240, new Set(), "exchange", false);
  colony.edit(240, new Set(f.ids.keys()), "bleach");
  for (const t of [240, 248, 272]) capture(grow(t));
}
writeFileSync(file("interventions.bin"), Buffer.concat(samples));
