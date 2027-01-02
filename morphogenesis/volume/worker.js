// Changes to pigment and exchange leave movement, division and repair unchanged.
// The two matched color trajectories share the same particle records.
let api, offset;
self.onmessage = async ({ data }) => {
  try {
    if (!api) {
      const { instance } = await WebAssembly.instantiate(
        await fetch(new URL("growth.wasm?v=22", import.meta.url)).then((r) =>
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
      if (data.rule.length) {
        if (data.rule.length !== 16000) throw Error("Invalid pigment rule");
        new Uint8Array(api.memory.buffer, api.decoder(), 16000).set(data.rule);
      }
      if (data.chroma.length) {
        if (data.chroma.length !== 36537)
          throw Error("Invalid local color rule");
        new Uint8Array(
          api.memory.buffer,
          api.opticsRule(),
          data.chroma.length,
        ).set(data.chroma);
      }
      if (api.develop(25001, data.chroma.length ? 2 : 0))
        throw Error("Invalid scene");
    } else {
      new Uint8Array(api.memory.buffer, api.excision(), data.mask.length).set(
        data.mask,
      );
      if (
        api.intervene(+(data.arm >= 0), Math.max(0, data.arm), +data.bleach) !==
        0
      )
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
    const records = new Uint32Array(
      api.memory.buffer,
      api.lineage(),
      api.lineageCount() * 5,
    ).slice();
    const ids = [],
      frames = [],
      colors = [],
      tensors = [];
    for (let k = 0; k <= 96; k++) {
      const f = read(k).slice();
      for (let j = 0; j < f.length; j += 13) {
        for (let a = 0; a < 3; a++) f[j + a] -= offset[a];
        if (growing && k === 96) f[j + 8] = 1 + j / 13;
      }
      frames.push(f);
      ids.push(
        new Uint32Array(
          api.memory.buffer,
          api.cellIds() + 4 * k * (growing ? 4096 : 8300),
          f.length / 13,
        ).slice(),
      );
      // Symmetric world covariance xx, yy, zz, xy, xz, yz for the same cells.
      tensors.push(
        new Float32Array(
          api.memory.buffer,
          api.tensors() + k * 24 * (growing ? 4096 : 8300),
          (6 * f.length) / 13,
        ).slice(),
      );
      const c = new Uint8Array(
        api.memory.buffer,
        api.pigments() + k * 8 * (growing ? 4096 : 8300),
        (8 * f.length) / 13,
      );
      // Pigment channels for one cell, in both exchange conditions:
      // previous RGB + dye (2 x 4 bytes), then the improved RGB (2 x 3).
      const n = f.length / 13;
      const revised = new Uint8Array(
        api.memory.buffer,
        api.localColors() + k * 6 * (growing ? 4096 : 8300),
        6 * n,
      );
      const out = new Uint8Array(n * 14);
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < 8; j++) out[14 * i + j] = c[8 * i + j];
        for (let j = 0; j < 6; j++) out[14 * i + 8 + j] = revised[6 * i + j];
      }
      colors.push(out);
    }
    self.postMessage(
      { frames, colors, tensors, ids, records, growing, bleach: data.bleach },
      [...frames, ...colors, ...tensors, ...ids, records].map((f) => f.buffer),
    );
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
