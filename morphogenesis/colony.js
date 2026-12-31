// Each frame stores the live particles in simulation order and a parallel array
// of lineage IDs. The simulator only receives the model and an excision mask.
export class Colony {
  constructor(wasm, bank) {
    this.api = new WebAssembly.Instance(new WebAssembly.Module(wasm), {
      wasi_snapshot_preview1: {
        fd_close: () => 8,
        fd_seek: () => 8,
        fd_write: () => 8,
      },
    }).exports;
    this.api._initialize();
    this.bank = new Float32Array(bank);
  }
  init(index, seed = 11000) {
    const { api, bank } = this;
    const table = new Float32Array(api.memory.buffer, api.coefficients(), 1945);
    table.set(bank.subarray(0, 24));
    table[24] = 0;
    for (let i = 0; i < 384; i++) {
      table.set(bank.subarray(24 + i * 4, 28 + i * 4), 25 + i * 5);
      table[29 + i * 5] = bank[1560 + index * 384 + i];
    }
    api.start(seed);
    this.index = index;
    this.frames = [];
    this.nodes = [null];
    this.injuries = [];
    this.remember(0, Uint32Array.of(this.birth(0, 0)), 0, 0, 0);
  }
  response(h) {
    // Evaluate the scalar response of the visible signals for the microscope.
    const a = this.bank;
    let value = 0;
    for (let i = 0; i < 384; i++) {
      const k = 24 + i * 4;
      const d =
        (h[0] - a[k]) ** 2 + (h[1] - a[k + 1]) ** 2 + (h[2] - a[k + 2]) ** 2;
      value += a[1560 + this.index * 384 + i] / (1 + d * a[k + 3]) ** 2;
    }
    return value;
  }
  birth(parent, t) {
    const id = this.nodes.length,
      p = this.nodes[parent];
    const node = {
      id,
      parent,
      born: t,
      end: Infinity,
      fate: "alive",
      children: [],
      depth: p ? p.depth + 1 : 0,
      clone: 1,
    };
    if (p) {
      node.clone = p.depth < 5 ? p.clone * 2 + p.children.length : p.clone;
      p.children.push(id);
    }
    this.nodes.push(node);
    return id;
  }
  retire(id, t, fate) {
    const a = this.nodes[id];
    a.end = t;
    a.fate = fate;
  }
  remember(t, ids, births, deaths, removed, origin = null) {
    const p = this.api;
    const raw = new Float32Array(
      p.memory.buffer,
      p.particles(),
      ids.length * 10,
    );
    // Retain just position, three signals and pigment activity.
    const values = new Float32Array(ids.length * 6);
    let mx = 0,
      my = 0;
    for (let i = 0; i < ids.length; i++) {
      const j = i * 6,
        k = i * 10;
      for (let l = 0; l < 5; l++) values[j + l] = raw[k + l];
      values[j + 5] = raw[k + 8];
      mx += values[j];
      my += values[j + 1];
    }
    this.frames[t] = {
      t,
      ids,
      origin,
      values,
      births,
      deaths,
      removed,
      n: ids.length,
      x: mx / ids.length,
      y: my / ids.length,
      total: this.nodes.length - 1,
    };
  }
  advance() {
    const { api, frames } = this,
      t = frames.length,
      prior = frames[t - 1].ids,
      n = api.advance();
    if (!n) return false;
    const prev = new Int32Array(api.memory.buffer, api.parents(), n),
      ids = new Uint32Array(n);
    let k = 0,
      forks = 0,
      lost = 0;
    // Two outputs from one input are siblings; an input with no output died.
    for (let i = 0; i < prior.length; i++) {
      const id = prior[i];
      if (prev[k] !== i) {
        this.retire(id, t, "death");
        lost++;
      } else if (prev[k + 1] === i) {
        this.retire(id, t, "division");
        ids[k++] = this.birth(id, t);
        ids[k++] = this.birth(id, t);
        forks++;
      } else ids[k++] = id;
    }
    if (k !== n || n !== prior.length + forks - lost)
      throw Error("Particle history mismatch");
    // Copy the exact predecessor slots before the next WASM step reuses them.
    this.remember(t, ids, forks, lost, 0, prev.slice());
    return true;
  }
  excise(t, indices) {
    const frame = this.frames[t],
      api = this.api;
    const keep = frame.ids.filter((_, i) => !indices.has(i));
    if (!keep.length || keep.length === frame.n) return false;
    const flags = new Uint8Array(api.memory.buffer, api.selection(), frame.n);
    flags.fill(0);
    for (const i of indices) flags[i] = 1;
    if (api.excise(t) !== keep.length)
      throw Error("Excision could not be replayed");
    this.frames.length = t + 1;
    this.nodes.length = frame.total + 1;
    for (let i = 1; i <= frame.total; i++) {
      const n = this.nodes[i];
      if (n.end > t) {
        n.fate = "alive";
        n.end = Infinity;
        n.children = [];
      }
    }
    this.injuries = this.injuries.filter((e) => e.t <= t);
    const cut = Array.from(indices, (i) => frame.ids[i]);
    for (const id of cut) this.retire(id, t, "cut");
    this.injuries.push({
      t,
      cut,
      positions: Array.from(indices, (i) => [
        frame.values[i * 6],
        frame.values[i * 6 + 1],
      ]),
    });
    this.remember(
      t,
      keep,
      frame.births,
      frame.deaths,
      frame.removed + cut.length,
      frame.origin.filter((_, i) => !indices.has(i)),
    );
    // A cut can remove a daughter at the very step it was born. Keep the
    // original pair for replay, including when several cuts share one step.
    this.frames[t].beforeCut = frame.beforeCut || frame;
    return true;
  }
  division(parent, t) {
    const node = this.nodes[parent];
    if (!node || node.end > t || node.fate !== "division") return null;
    const previous = this.frames[node.end - 1];
    const f = this.frames[node.end];
    const frame = f.beforeCut || f;
    const first = frame.ids.indexOf(node.children[0]);
    if (
      first < 0 ||
      frame.ids[first + 1] !== node.children[1] ||
      previous.ids[frame.origin[first]] !== parent ||
      frame.origin[first] !== frame.origin[first + 1]
    ) {
      throw Error("Division record mismatch");
    }
    return { previous, frame, mother: frame.origin[first], first };
  }
  census(t, selected) {
    const size = this.frames[t].total + 1,
      live = new Uint32Array(size),
      family = new Uint8Array(size);
    for (let i = 1; i < size; i++) {
      const p = this.nodes[i];
      live[i] = p.end > t ? 1 : 0;
      family[i] = i === selected || family[p.parent] ? 1 : 0;
    }
    for (let i = size - 1; i > 1; i--) live[this.nodes[i].parent] += live[i];
    return { live, family };
  }
  asCSV(t) {
    const rows = ["id,parent,generation,born,end,fate"];
    for (let i = 1; i <= this.frames[t].total; i++) {
      const n = this.nodes[i],
        past = n.end <= t;
      rows.push(
        [
          i,
          n.parent || "",
          n.depth,
          n.born,
          past ? n.end : "",
          past ? n.fate : "alive",
        ].join(","),
      );
    }
    return rows.join("\n") + "\n";
  }
}
