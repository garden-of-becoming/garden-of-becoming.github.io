// V1: ordinary fission ends a parent and creates two daughters. After injury,
// a surviving parent may instead bud repeatedly. Never infer ancestry by distance.
import { Colony } from "../colony.js?v=5";
export class Tissue extends Colony {
  init(index, weights, scenario = 0, seed = 3100) {
    const law = new Float32Array(weights),
      api = this.api;
    const analytic = law.length === 888;
    if (analytic) {
      if (law[0] !== 21 || law[1] !== 0 || ![1, 3, 4, 6].includes(scenario))
        throw Error("This rule uses autonomous pigment");
    } else if (
      law.length !== 14320 ||
      law[0] !== 21 ||
      law[1] !== 56 ||
      law[13432] !== 21 ||
      law[13433] !== 0 ||
      !law.every(Number.isFinite) ||
      this.settings.length !== 48
    )
      throw Error("Invalid V1 rule");
    const params = new Float32Array(
      api.memory.buffer,
      api.coefficients(),
      14368,
    );
    params.set(this.settings);
    params.set(law, analytic ? 48 + 13432 : 48);
    api.start(seed, scenario);
    this.scenario = scenario;
    this.index = index;
    this.frames = [];
    this.injuries = [];
    this.nodes = [null];
    this.remember(0, Uint32Array.of(this.birth(0, 0)), 0, 0, 0);
  }
  remember(t, ...args) {
    super.remember(t, ...args);
    const f = this.frames[t];
    f.v1 = true;
    f.buds = 0;
    f.span = Math.max(
      Math.min(0.105 + t * 0.013, 2.31),
      2.13 * f.extent + 0.08,
    );
    f.radius = t < 10 ? 0.006 : Math.min(0.0136, 0.0056 + t * 0.000052);
  }
  advance() {
    const t = this.frames.length,
      previous = this.frames[t - 1].ids,
      n = this.api.advance();
    if (!n) return false;
    const from = new Int32Array(
      this.api.memory.buffer,
      this.api.parents(),
      n,
    ).slice();
    const ids = new Uint32Array(n);
    let k = 0,
      forks = 0,
      deaths = 0;
    for (let j = 0; j < previous.length; j++) {
      const id = previous[j];
      if (from[k] !== j) {
        this.retire(id, t, "death");
        deaths++;
      } else if (from[k + 1] === j) {
        this.retire(id, t, "division");
        ids[k++] = this.birth(id, t);
        ids[k++] = this.birth(id, t);
        forks++;
      } else ids[k++] = id;
    }
    const normal = k;
    for (; k < n; k++) {
      const slot = -from[k] - 1;
      if (slot < 0 || slot >= normal) throw Error("Invalid budding parent");
      from[k] = from[slot];
      const child = this.birth(ids[slot], t);
      this.nodes[child].bud = true;
      ids[k] = child;
    }
    if (normal !== previous.length + forks - deaths)
      throw Error("Invalid V1 transition");
    this.remember(t, ids, forks, deaths, 0, from);
    this.frames[t].buds = n - normal;
    return true;
  }
  edit(t, indices, kind) {
    if (kind !== "cut") return false;
    const f = this.frames[t];
    const keepChildren = [];
    for (let id = 1; id <= f.total; id++) {
      const node = this.nodes[id];
      if (node.end > t && node.children.length)
        keepChildren.push([id, node.children.filter((k) => k <= f.total)]);
    }
    if (!super.edit(t, indices, kind)) return false;
    for (const [id, kids] of keepChildren) this.nodes[id].children = kids;
    this.frames[t].buds = f.buds;
    return true;
  }
  budRecord(id) {
    const node = this.nodes[id];
    const f = this.frames[node.born],
      frame = f.beforeCut || f;
    const first = frame.ids.indexOf(node.parent),
      second = frame.ids.indexOf(id);
    if (first < 0 || second < 0) throw Error("Missing bud record");
    return {
      frame,
      previous: this.frames[node.born - 1],
      first,
      second,
      mother: frame.origin[first],
      bud: true,
    };
  }
  asCSV(t) {
    const lines = ["id,parent,generation,born,end,fate,origin"];
    for (let id = 1; id <= this.frames[t].total; id++) {
      const n = this.nodes[id],
        past = n.end <= t;
      lines.push(
        [
          id,
          n.parent || "",
          n.depth,
          n.born,
          past ? n.end : "",
          past ? n.fate : "alive",
          n.bud ? "bud" : n.parent ? "division" : "founder",
        ].join(","),
      );
    }
    return lines.join("\n") + "\n";
  }
}
