import { Tissue } from "./tissue.js";

async function load(file) {
  const response = await fetch(new URL("data/" + file, import.meta.url));
  if (!response.ok) throw Error(file);
  return response.arrayBuffer();
}

const ready = Promise.all(
  ["v1.wasm", "settings.bin", "rules/butterfly.bin"].map(load),
).then(([module, settings, rule]) => {
  const colony = new Tissue(module, settings);
  colony.init(1, rule);
  return colony;
});

let sent = 0;
self.onmessage = async ({ data: through }) => {
  try {
    const colony = await ready;
    while (sent <= through) {
      if (sent && !colony.advance()) throw Error("Population limit");
      const { t, n, origin, values, v1, span, radius } = colony.frames[sent++];
      const buffers = [values.buffer];
      if (origin) buffers.push(origin.buffer);
      self.postMessage({ t, n, origin, values, v1, span, radius }, buffers);
    }
  } catch {
    self.postMessage(null);
  }
};
