// Keep the growth engine isolated: it receives only spline weights and edits.
let api, offset;
self.onmessage = async ({ data }) => {
  try {
    if (!api) {
      const { instance } = await WebAssembly.instantiate(
        await fetch(new URL("growth.wasm", import.meta.url)).then((r) =>
          r.arrayBuffer(),
        ),
        {
          wasi_snapshot_preview1: {
            fd_close: () => 8,
            fd_seek: () => 8,
            fd_write: () => 8,
          },
        },
      );
      api = instance.exports;
      api._initialize();
    }
    const growing = !!data.bank;
    if (growing) {
      new Uint8Array(api.memory.buffer, api.coefficients()).set(data.bank);
      api.develop(25001);
    } else {
      new Uint8Array(api.memory.buffer, api.excision(), data.mask.length).set(
        data.mask,
      );
      if (api.intervene(+(data.arm >= 0), Math.max(0, data.arm)) !== 0)
        throw Error("Population limit reached. Mark a smaller cut.");
    }
    const stats = new Int32Array(
      api.memory.buffer,
      api.report(),
      growing ? 97 : 291,
    );
    const read = (k) =>
      new Float32Array(
        api.memory.buffer,
        api.positions() + k * 52 * (growing ? 4096 : 8300),
        13 * stats[growing ? k : k * 3],
      );
    if (growing) {
      const f = read(96);
      offset = [0, 0, 0];
      for (let j = 0; j < f.length; j += 13)
        for (let a = 0; a < 3; a++) offset[a] += f[j + a] / (f.length / 13);
    }
    const frames = [];
    for (let k = 0; k <= 96; k++) {
      const f = read(k).slice();
      for (let j = 0; j < f.length; j += 13) {
        for (let a = 0; a < 3; a++) f[j + a] -= offset[a];
        if (growing && k === 96) f[j + 8] = 1 + j / 13;
      }
      frames.push(f);
    }
    self.postMessage(
      { frames, growing },
      frames.map((f) => f.buffer),
    );
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
