// Use the same V5 runtime, seed and parent slots as the full experiment.
// Send only what the preview needs. Transferring a frame leaves its IDs in
// the worker so Colony can identify the next generation.
import { Colony } from "./colony.js?v=5";

async function load(file) {
  const response = await fetch(new URL("data/" + file, import.meta.url));
  if (!response.ok) throw Error(file);
  return response.arrayBuffer();
}

const ready = Promise.all(
  ["v5.wasm", "settings.bin", "rules/butterfly.bin"].map(load),
).then(([module, settings, rule]) => {
  const colony = new Colony(module, settings);
  colony.init(1, rule);
  return colony;
});

let sent = 0;
self.onmessage = async ({ data: through }) => {
  try {
    const colony = await ready;
    while (sent <= through) {
      if (sent && !colony.advance()) throw Error("Population limit");
      const { t, n, origin, values } = colony.frames[sent++];
      const buffers = [values.buffer];
      if (origin) buffers.push(origin.buffer);
      self.postMessage({ t, n, origin, values }, buffers);
    }
  } catch {
    self.postMessage(null);
  }
};
