import { Lineage, status } from "../tree.js?v=7";

// Birth IDs are consecutive. Keep the simulation step, not the index of the
// nearest sampled image, so even very short-lived daughters are represented.
export class Pedigree {
  constructor(records, stop) {
    const fates = ["alive", "division", "death", "cut"];
    this.nodes = [null];
    for (let k = 0; k < records.length; k += 5) {
      const id = this.nodes.length,
        parent = records[k],
        p = this.nodes[parent];
      const node = {
        id,
        parent,
        born: records[k + 1],
        end: records[k + 3] ? records[k + 2] : Infinity,
        fate: fates[records[k + 3]],
        bud: !!records[k + 4],
        children: [],
        depth: p ? p.depth + 1 : 0,
        clone: !p ? 1 : p.depth < 5 ? p.clone * 2 + p.children.length : p.clone,
      };
      if (p) p.children.push(id);
      this.nodes.push(node);
    }
    this.frames = [];
    let total = 0;
    for (let t = 0; t <= stop; t++) {
      while (this.nodes[total + 1]?.born <= t) total++;
      this.frames.push({ total });
    }
  }
  census(t, selected) {
    const last = this.frames[t].total;
    const live = new Uint32Array(last + 1),
      family = new Uint8Array(last + 1);
    for (let id = 1; id <= last; id++) {
      const node = this.nodes[id];
      live[id] = +(node.end > t);
      family[id] = +(id === selected || family[node.parent]);
    }
    for (let id = last; id > 1; id--) live[this.nodes[id].parent] += live[id];
    return { live, family };
  }
  csv(t) {
    const lines = ["id,parent,generation,born,end,fate,origin"];
    for (let id = 1; id <= this.frames[t].total; id++) {
      const n = this.nodes[id];
      lines.push(
        [
          id,
          n.parent || "",
          n.depth,
          n.born,
          n.end <= t ? n.end : "",
          status(n, t),
          n.bud ? "bud" : n.parent ? "division" : "founder",
        ].join(","),
      );
    }
    return lines.join("\n") + "\n";
  }
}

export function createTree({ pick, stop, seek, reveal, scene }) {
  const $ = (id) => document.getElementById(id);
  // Reuse the 2D dialog's layout and tree renderer, with isolated controls.
  const dialog = $("tree").cloneNode(true);
  for (const item of [dialog, ...dialog.querySelectorAll("[id]")])
    item.id = "v-" + item.id;
  dialog.setAttribute("aria-labelledby", "v-treeTitle");
  document.body.append(dialog);
  $("v-treeTitle").textContent = "3D cell lineage";
  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  const mini = new Lineage($("v-mini"), pick, true);
  const large = new Lineage(
    $("v-large"),
    (id) => {
      if (near) large.reset();
      pick(id);
    },
    false,
  );
  let near = false,
    model,
    time,
    selected,
    census;
  const button = $("v-branch");
  function describe(el, n) {
    const fate = status(n, time);
    const label =
      fate === "alive"
        ? "Living"
        : { cut: "Cut", death: "Died", division: "Divided" }[fate] +
          " at " +
          n.end;
    const count = census.live[n.id];
    el.innerHTML =
      "<h3>" +
      (n.id === 1 ? "Founder" : "Cell") +
      " #" +
      n.id +
      "<span>" +
      label +
      "</span></h3><p>Generation " +
      n.depth +
      " · " +
      (n.bud ? "Bud" : "Born") +
      " at step " +
      n.born +
      "<br>" +
      count.toLocaleString("en-US") +
      " living in this branch</p>";
  }
  function expanded() {
    if (!dialog.open || !model) return;
    const node = model.nodes[selected],
      last = model.frames[time].total;
    large.draw(model, time, selected, census, near);
    describe($("v-focusInfo"), node);
    const relatives = $("v-family");
    relatives.replaceChildren();
    function group(title, ids) {
      const valid = ids.filter((x) => x && x <= last);
      if (!valid.length) return;
      const head = document.createElement("h3");
      head.textContent = title;
      relatives.append(head);
      for (const id of valid) {
        const btn = document.createElement("button");
        btn.textContent = "#" + id;
        btn.onclick = () => {
          large.reset();
          pick(id);
        };
        relatives.append(btn);
      }
    }
    if (node.parent) {
      const p = model.nodes[node.parent];
      group("Parent", [node.parent]);
      if (p.parent) group("Earlier ancestors", [...new Set([1, p.parent])]);
      group(
        node.bud ? "Other buds" : "Sibling",
        p.children.filter((x) => x !== selected),
      );
    }
    group(node.fate === "division" ? "Daughters" : "Buds", node.children);
    $("v-find").disabled = !census.live[selected];
    const first = model.frames.length > 385 ? 384 : 0;
    const sample =
      first +
      Math.max(0, Math.ceil((node.born - first) / (first ? 2 : 4))) *
        (first ? 2 : 4);
    $("v-jump").textContent = "Show step " + sample;
    $("v-jump").title = "First sampled frame at or after birth in this run";
    $("v-jump").onclick = () => {
      dialog.close();
      seek(sample);
    };
  }
  function open(local) {
    if (!model) return;
    stop();
    near = local;
    large.reset();
    $("v-allTree").setAttribute("aria-pressed", String(!near));
    $("v-nearTree").setAttribute("aria-pressed", String(near));
    if (!dialog.open) {
      dialog.showModal();
      dialog.scrollTop = 0;
    }
    expanded();
  }
  $("v-find").textContent = "See in 3D";
  $("v-find").onclick = () => {
    dialog.close();
    reveal();
  };
  $("v-expand").onclick = () => open(false);
  button.onclick = () => open(selected !== 1);
  $("v-allTree").onclick = () => open(false);
  $("v-nearTree").onclick = () => open(true);
  $("v-treeIn").onclick = () => large.zoom(1.6);
  $("v-treeOut").onclick = () => large.zoom(1 / 1.6);
  $("v-treeHome").onclick = () => {
    large.reset();
    large.render();
  };
  $("v-saveTree").onclick = $("v-csv").onclick = () => {
    if (!model) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([model.csv(time)], { type: "text/csv" }),
    );
    link.download = scene() + "-3d-lineage-step-" + time + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 15000);
  };
  new ResizeObserver(() => mini.render()).observe($("v-mini"));
  new ResizeObserver(expanded).observe($("v-large"));
  return function update(source, t, id) {
    if (source === model && time === t && id === selected) return census;
    model = source;
    time = t;
    selected = id;
    census = model.census(time, selected);
    mini.draw(model, time, selected, census);
    describe($("v-selected"), model.nodes[selected]);
    button.textContent = selected === 1 ? "Explore tree" : "Explore branch";
    expanded();
    return census;
  };
}
