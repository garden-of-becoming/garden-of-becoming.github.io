// Run the same WASM and JS lineage recorder as the live website.
import { existsSync, readFileSync as read } from "node:fs";
import { Colony } from "../colony.js";
const local = (name) => new URL(name, import.meta.url);
const [name = "lizard", t = "160", file] = process.argv.slice(2);
const names = JSON.parse(read(local("../data/specimens.json")));
const index = names.findIndex((item) => item.id === name);
if (index < 0 || !Number.isInteger(+t) || +t < 0 || +t > 512)
  throw Error(
    "Specify a specimen ID from specimens.json and a step from 0 to 512",
  );
const wasm = existsSync(local("tissue.wasm"))
  ? local("tissue.wasm")
  : local("../data/tissue.wasm");
const buffer = (bytes) =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const c = new Colony(read(wasm), buffer(read(local("../data/response.bin"))));
if (file) {
  const table = new Float32Array(buffer(read(file)));
  if (table.length !== 1921 || table[0] !== 0 || !table.every(Number.isFinite))
    throw Error("Expected a 384-term rule from fit.py");
  for (let i = 0; i < 384; i++) {
    c.bank.set(table.subarray(1 + i * 5, 5 + i * 5), 24 + i * 4);
    c.bank[1560 + index * 384 + i] = table[5 + i * 5];
  }
}
c.init(index, 11000);
for (let i = 0; i < +t; i++)
  if (!c.advance()) throw Error("Population limit or extinction");
console.error(name, "step", t, c.frames.at(-1).n, "living cells");
process.stdout.write(c.asCSV(+t));
