// Run the same WASM and JS lineage recorder as the live website.
import { existsSync, readFileSync as read } from "node:fs";
import { Colony } from "../colony.js";
const local = (name) => new URL(name, import.meta.url);
const [name = "lizard", t = "240", file] = process.argv.slice(2);
const names = JSON.parse(read(local("../data/specimens.json")));
const index = names.findIndex((item) => item.id === name);
if (index < 0 || !Number.isInteger(+t) || +t < 0 || +t > 512)
  throw Error(
    "Specify a specimen ID from specimens.json and a step from 0 to 512",
  );
const wasm = existsSync(local("tissue.wasm"))
  ? local("tissue.wasm")
  : local("../data/v5.wasm");
const buffer = (bytes) =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const c = new Colony(read(wasm), buffer(read(local("../data/settings.bin"))));
const weights = buffer(read(file || local("../data/rules/" + name + ".bin")));
c.init(index, weights);
for (let i = 0; i < +t; i++)
  if (!c.advance()) throw Error("Population limit or extinction");
console.error(name, "step", t, c.frames.at(-1).n, "living cells");
process.stdout.write(c.asCSV(+t));
