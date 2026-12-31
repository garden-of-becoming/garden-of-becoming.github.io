import { Colony } from "./colony.js?v=2";
import { Lineage, status, point } from "./tree.js";
import { TissueView, localDiagram, drawDivision } from "./render.js?v=2";
import { readPalettes } from "./colors.js";

const $ = (id) => document.getElementById(id),
  all = (s) => Array.from(document.querySelectorAll(s));
const show = (id, on) => ($(id).hidden = !on);
const toggle = (id, on) => $(id).setAttribute("aria-pressed", on);
const count = (v) => v.toLocaleString("en-US");

const normalTip = "Select a cell to replay its birth, or switch to Cut.";
let camera = [0, 0, 2.32],
  colony,
  items,
  palettes,
  thumbs,
  step = 0,
  limit = 512,
  selected = 1,
  ready = false,
  playing = false,
  cutting = false,
  busy = false;
let genealogy,
  diagram,
  localId = 1,
  lesson = 0,
  near = false,
  token = 0,
  next = 0,
  requestID = 0,
  nearVisible = false,
  visible = false,
  opening = false;
const current = () => colony.frames[step];
const hint = (text) => ($("hint").textContent = text);
function liveId() {
  if (!ready) return 1;
  const nodes = colony.nodes;
  let a = selected;
  while (a > current().total) a = nodes[a]?.parent || 1;
  return a;
}
function pick(id) {
  if (busy || cutting) return;
  play(false);
  selected = id;
  if (current().ids.includes(id)) localId = id;
  refresh();
}
const mini = new Lineage($("mini"), pick, true);
const large = new Lineage($("large"), pick, false);
const tissue = new TissueView($("body"), {
  busy: () => busy,
  frame: (t) => colony.frames[t],
  cutting: () => cutting,
  select: pick,
  marks: (n, strokes) => {
    $("marked").textContent = count(n) + " cells";
    $("undo").disabled = $("clear").disabled = !strokes;
    $("apply").disabled = !n || n === current().n;
    if (cutting)
      hint(
        n === current().n
          ? "Leave at least one cell alive."
          : n
            ? "Confirm the cut to resume growth."
            : cutHint(),
      );
  },
  tip: (id, p) => {
    show("tooltip", !!id);
    if (id) {
      $("tooltip").textContent = "Cell #" + id;
      $("tooltip").style.left =
        Math.max(3, Math.min(p[0] + 11, $("stage").clientWidth - 116)) + "px";
      $("tooltip").style.top = Math.max(5, p[1] - 36) + "px";
    }
  },
  magnification: (z) =>
    ($("recenter").textContent = Math.round(z * 10) / 10 + "×"),
});
function describe(node, detail) {
  const state = status(node, step),
    life =
      state === "alive"
        ? "Living"
        : { division: "Divided", cut: "Excised", death: "Died" }[state] +
          " at " +
          node.end;
  const n = genealogy.live[node.id];
  detail.innerHTML =
    "<h3>" +
    (node.id === 1 ? "Founder" : "Cell") +
    " #" +
    node.id +
    "<span>" +
    life +
    "</span></h3><p>Generation " +
    node.depth +
    " &nbsp;·&nbsp; Born at step " +
    node.born +
    "<br>" +
    count(n) +
    " living " +
    (state === "alive"
      ? "in this branch"
      : n === 1
        ? "descendant"
        : "descendants") +
    "</p>";
}
function relatives(id) {
  const n = colony.nodes[id];
  const box = $("family");
  box.replaceChildren();
  function group(name, keys) {
    if (!keys.length) return;
    const h = document.createElement("h3");
    h.textContent = name;
    box.append(h);
    for (const key of keys) {
      const b = document.createElement("button");
      b.textContent = "#" + key;
      b.onclick = () => {
        large.reset();
        pick(key);
      };
      box.append(b);
    }
  }
  if (n.parent)
    group("Ancestors", [
      ...new Set([1, colony.nodes[n.parent].parent, n.parent].filter(Boolean)),
    ]);
  if (n.parent)
    group(
      "Sibling",
      colony.nodes[n.parent].children.filter((x) => x !== id),
    );
  if (n.end <= step) group("Daughters", n.children);
  $("find").disabled = !genealogy.live[id];
  $("jump").textContent = "Birth · step " + n.born;
}
function treeDraw() {
  const id = liveId();
  if ($("tree").open) {
    large.draw(colony, step, id, genealogy, near);
    describe(colony.nodes[id], $("focusInfo"));
    relatives(id);
  }
}
// Recompute the local crowding term from the same pre-move positions as observe().
function crowding(frame, i) {
  let sum = 0;
  const v = frame.values,
    spacing = colony.bank[1];
  for (let j = 0; j < frame.n; j++)
    if (j !== i) {
      const squared =
        (v[j * 6] - v[i * 6]) ** 2 + (v[j * 6 + 1] - v[i * 6 + 1]) ** 2;
      sum += Math.max(0, 1 - squared / (4 * spacing * spacing));
    }
  return sum;
}
function updateDiagram() {
  if (!ready || !nearVisible) return;
  const f = current();
  if (!f.ids.includes(localId)) {
    const i = f.ids.findIndex((id) => genealogy.family[id]);
    localId = f.ids[i < 0 ? Math.floor(f.n / 2) : i];
  }
  diagram = localDiagram($("neighbors"), f, localId, lesson);
  if (diagram) {
    $("neighborsInfo").textContent =
      diagram.n + " nearby " + (diagram.n === 1 ? "cell" : "cells");
    const start = f.ids.indexOf(localId) * 6 + 2,
      channels = f.values.subarray(start, start + 3);
    channels.forEach(
      (value, k) => ($("ch" + k).textContent = value.toFixed(3)),
    );
    const score = colony.response(channels),
      density = crowding(f, f.ids.indexOf(localId));
    $("propensity").textContent = score.toFixed(3);
    $("scoreCursor").style.left = Math.max(0, Math.min(100, score * 100)) + "%";
    const message =
      score > 0.61
        ? density < 5
          ? "This cell clears both thresholds for a division attempt."
          : "Crowding blocks division despite a high score."
        : score < 0.37
          ? density > 0
            ? "This cell can die if checked."
            : "An isolated cell is spared at a low score."
          : "The score is in the survival band.";
    $("decision").textContent =
      "Crowding " + density.toFixed(2) + ". " + message;
    $("scopeReplay").disabled = localId === 1;
  }
}
function refresh(phase = 1) {
  if (!ready) return;
  const f = current(),
    id = liveId(),
    node = colony.nodes[id];
  genealogy = colony.census(step, id);
  tissue.draw(
    f,
    colony.nodes,
    $("view").value,
    id,
    genealogy,
    camera,
    colony.frames[step - 1],
    palettes[colony.index],
    phase,
    playing,
  );
  const divided = node.end <= step && node.fate === "division";
  show("watchDivision", !cutting);
  $("watchDivision").disabled = busy || f.total === 1;
  $("watchDivision").querySelector("span").textContent =
    id === 1 ? "Watch division" : divided ? "Replay division" : "Replay birth";
  show(
    "splitKey",
    !cutting &&
      (playing || f.births > 0) &&
      (playing ||
        f.n <= 20 ||
        (id !== 1 && (node.born === step || (divided && node.end === step)))),
  );
  $("viewSource").textContent = {
    emoji: "Reference colors",
    pigment: "Self-organized spots",
    signals: "Three local signals",
    family: "Lineage colors",
    motion: "24-step trails · 100×",
  }[$("view").value];
  $("population").textContent = count(f.n) + (f.n === 1 ? " cell" : " cells");
  $("step").textContent = "Step " + step;
  $("position").max = limit;
  $("position").value = step;
  $("eventCount").textContent =
    f.births +
    " " +
    (f.births === 1 ? "division" : "divisions") +
    " · " +
    f.deaths +
    " " +
    (f.deaths === 1 ? "death" : "deaths") +
    " this step" +
    (f.removed ? " · " + f.removed + " removed" : "");
  show("traceGrowth", !cutting && colony.injuries.some((e) => e.t < step));
  $("tryCut").disabled = busy || f.n < 3 || cutting;
  $("cutMode").disabled = busy || f.n < 2;
  $("inspectMode").disabled = busy;
  $("branch").textContent = id === 1 ? "Explore tree" : "Explore branch";
  if (!cutting) {
    if (!playing || step % 2 === 0 || step === limit)
      mini.draw(colony, step, id, genealogy);
    describe(node, $("selected"));
    treeDraw();
    if (
      id === 1 &&
      selected === 1 &&
      $("hint").textContent.startsWith("Cell #")
    )
      hint(normalTip);
    if (id !== 1 && $("view").value === "motion" && node.end > step) {
      let j = f.ids.indexOf(id),
        distance = 0;
      const start = Math.max(node.born, step - 24);
      for (let t = step; t > start; t--) {
        const frame = colony.frames[t],
          prev = colony.frames[t - 1],
          k = frame.origin[j];
        distance += Math.hypot(
          frame.values[j * 6] - prev.values[k * 6],
          frame.values[j * 6 + 1] - prev.values[k * 6 + 1],
        );
        j = k;
      }
      hint(
        "Cell #" +
          id +
          (start === step
            ? " was just born. Its track starts here."
            : " moved " +
              distance.toFixed(6) +
              " units over " +
              (step - start) +
              " steps. Trails are enlarged 100×."),
      );
    } else if (id !== 1) {
      const parent = divided ? node : colony.nodes[node.parent];
      hint(
        "Cell #" +
          parent.id +
          " → #" +
          parent.children.join(" + #") +
          " at step " +
          parent.end +
          ". Select empty space to clear.",
      );
    } else if (f.n <= 20 && f.births && selected === 1) {
      const parent = colony.nodes[colony.nodes[f.total].parent];
      hint(
        "Cell #" +
          parent.id +
          " → #" +
          parent.children.join(" + #") +
          " at step " +
          parent.end +
          ".",
      );
    }
  }
  updateDiagram();
}
function scars() {
  $("scars").replaceChildren();
  for (const e of colony.injuries) {
    const mark = document.createElement("i");
    mark.style.left = (e.t / limit) * 100 + "%";
    $("scars").append(mark);
  }
}
function play(run) {
  playing = run;
  next = 0;
  $("playPause").setAttribute("aria-label", run ? "Pause" : "Play");
  $("playPause")
    .querySelector("use")
    .setAttribute("href", run ? "#pause" : "#play");
  if (run) {
    if (!step) hint("One founder cell. Watch it divide into two daughters.");
    schedule();
  } else if (ready && tissue.f && tissue.amount < 1) tissue.interpolate(1);
}
function schedule() {
  if (playing && visible && !document.hidden && !requestID)
    requestID = requestAnimationFrame(loop);
}
function forward() {
  if (step + 1 === colony.frames.length && !colony.advance()) {
    play(false);
    hint(
      "This run reached a population limit. Restart or rewind to try another cut.",
    );
    return false;
  }
  step++;
  return true;
}
let duration = 1;
function loop(now) {
  requestID = 0;
  if (!playing || !visible || document.hidden) return;
  // Give the founder its own moment on screen before the first split.
  if (!next) next = now + (step === 0 ? 1400 / Number($("speed").value) : 0);
  // Never catch up a long stall by skipping several visible divisions.
  if (now - next > 120) next = now;
  const initial = step,
    start = performance.now();
  while (
    playing &&
    now >= next &&
    step < limit &&
    performance.now() - start < 14
  ) {
    duration =
      (step < 2
        ? 1450
        : step < 5
          ? 680
          : step < 8
            ? 350
            : step < 20
              ? 115
              : step < 112
                ? 51
                : 35) / Number($("speed").value);
    next += duration;
    if (!forward()) break;
    if (opening && step === 160) {
      opening = false;
      play(false);
      hint(normalTip);
    }
  }
  if (step === limit) play(false);
  const phase =
    playing && !current().removed
      ? Math.max(0, Math.min(1, 1 - (next - now) / duration))
      : 1;
  if (initial !== step || !playing) refresh(phase);
  else if (tissue.running && tissue.progress < 1 && phase > tissue.progress)
    tissue.interpolate(phase);
  schedule();
}
async function seek(to) {
  opening = false;
  const my = ++token;
  play(false);
  if (cutting) tissue.clear();
  busy = true;
  step = Math.min(to, colony.frames.length - 1);
  if (to > step) hint("Computing growth…");
  while (step < to) {
    const start = performance.now();
    while (step < to && performance.now() - start < 14) {
      if (!forward()) {
        busy = false;
        show("loading", false);
        refresh();
        return false;
      }
    }
    if (step < to) {
      refresh();
      await new Promise(requestAnimationFrame);
      if (token !== my) return false;
    }
  }
  busy = false;
  show("loading", false);
  hint(cutting ? cutHint() : normalTip);
  refresh();
  return true;
}
function pauseOrRun() {
  if (!ready) return;
  if (busy) {
    ++token;
    busy = false;
    show("loading", false);
  }
  if (cutting) setTool(false);
  if (step === limit) step = 0;
  play(!playing);
  refresh();
}
function cutHint() {
  return tissue.kind === "pen"
    ? "Paint over cells to remove them. Multiple strokes are allowed."
    : "Draw a closed loop around the cells to remove.";
}
function setTool(on) {
  if (!ready || busy) return;
  play(false);
  cutting = on;
  selected = 1;
  toggle("inspectMode", !on);
  toggle("cutMode", on);
  show("genealogy", !on);
  show("edit", on);
  show("tooltip", false);
  tissue.clear();
  hint(on ? cutHint() : normalTip);
  refresh();
}
function mode(kind) {
  tissue.kind = kind;
  toggle("pen", kind === "pen");
  toggle("loop", kind === "loop");
  show("radiusLabel", kind === "pen");
  hint(cutHint());
  tissue.render();
}
function apply() {
  if (busy || !cutting || $("apply").disabled) return;
  const n = tissue.marked.size;
  if (!colony.excise(step, tissue.marked)) return;
  opening = false;
  limit = Math.max(limit, step + 220);
  scars();
  setTool(false);
  hint(
    count(n) +
      " cells removed at step " +
      step +
      ". Watch the edge of the wound.",
  );
  play(true);
  next = performance.now() + 650;
}
async function preset() {
  if (!ready) return;
  if (cutting) setTool(false);
  if (step < 100 && !(await seek(160))) return;
  tissue.resetCamera();
  setTool(true);
  tissue.preset("right");
  hint("Previewing a right cut. Confirm to regrow, or edit the selection.");
}
function csv() {
  const url = URL.createObjectURL(
    new Blob([colony.asCSV(step)], { type: "text/csv" }),
  );
  const link = document.createElement("a");
  link.download = items[colony.index].id + "-lineage-step-" + step + ".csv";
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}
function switchTree(branch) {
  near = branch;
  large.reset();
  toggle("allTree", !near);
  toggle("nearTree", near);
  treeDraw();
}
function openTree(branch) {
  if (!ready || busy) return;
  play(false);
  refresh();
  $("tree").showModal();
  $("tree").scrollTop = 0;
  switchTree(branch);
}
function thumb(c, index) {
  const ctx = c.getContext("2d"),
    w = c.width;
  ctx.clearRect(0, 0, w, w);
  const preview = palettes[index].preview;
  const data = thumbs.subarray(1600 * index, 1600 * (index + 1)),
    scale = w / 256;
  for (let j = 0; j < data.length; j += 2) {
    ctx.fillStyle = preview[j / 2];
    ctx.beginPath();
    ctx.arc(
      data[j] * scale,
      w - data[j + 1] * scale,
      Math.max(0.9, scale * 4),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
}
function gallery() {
  items.forEach((item, i) => {
    const b = document.createElement("button"),
      c = document.createElement("canvas");
    c.width = c.height = 184;
    b.dataset.label =
      item.title.toLowerCase() + " " + item.id.replaceAll("_", " ");
    b.append(c, document.createTextNode(item.title));
    thumb(c, i);
    b.onclick = () => {
      $("library").close();
      init(i);
    };
    $("specimens").append(b);
  });
}
function init(i, explicitReplay = false) {
  play(false);
  busy = false;
  token++;
  const pts = thumbs.subarray(i * 1600, (i + 1) * 1600);
  let extent = 0;
  for (const v of pts) extent = Math.max(extent, Math.abs(v - 127) / 98);
  camera = [0, 0, Math.max(2.18, 2 * extent + 0.21)];
  colony.init(i);
  ready = true;
  selected = 1;
  localId = 1;
  step = 0;
  limit = 512;
  tissue.resetCamera();
  mini.reset();
  scars();
  $("name").textContent = items[i].title;
  $("choose").setAttribute(
    "aria-label",
    "Choose specimen, currently " + items[i].title,
  );
  thumb($("tiny"), i);
  all("#specimens button").forEach((b, j) => toggleButton(b, j === i));
  setTool(false);
  show("loading", false);
  opening = true;
  if (
    explicitReplay ||
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    play(true);
  } else {
    hint("Press Play to watch the first cell divide.");
  }
}
function toggleButton(b, state) {
  b.setAttribute("aria-pressed", state);
}
let split,
  replayID = 0;
function renderSplit() {
  if (!$("division").open || !split) return;
  drawDivision(
    $("splitCanvas"),
    split,
    $("view").value,
    palettes[colony.index],
    colony.nodes,
    Number($("splitTime").value) / 1000,
  );
}
function replay() {
  cancelAnimationFrame(replayID);
  const start = performance.now();
  function tick(now) {
    if (!$("division").open) return;
    const u = Math.max(0, Math.min(1, (now - start - 350) / 1700));
    $("splitTime").value = 1000 * u * u * (3 - 2 * u);
    renderSplit();
    if (u < 1) replayID = requestAnimationFrame(tick);
  }
  tick(start);
}
function watchDivision(target = liveId()) {
  if (!ready || cutting || busy || current().total === 1) return;
  play(false);
  refresh();
  const node = colony.nodes[target];
  // Nodes are appended in pairs at division. With no explicit selection,
  // the last ID so far points back to the latest recorded division.
  const parent =
    node.id === 1
      ? colony.nodes[current().total].parent
      : node.fate === "division" && node.end <= step
        ? node.id
        : node.parent;
  split = colony.division(parent, step);
  if (!split) return;
  const { frame, previous, first } = split;
  $("divisionCaption").innerHTML =
    "<b>Parent #" +
    parent +
    "</b> &nbsp;→&nbsp; <strong>Daughters #" +
    frame.ids[first] +
    " and #" +
    frame.ids[first + 1] +
    "</strong>";
  $("parentStep").textContent = "Step " + previous.t;
  $("daughterStep").textContent =
    "Step " +
    frame.t +
    (frame !== colony.frames[frame.t] ? " · before cut" : "");
  const updated = frame.values.subarray(first * 6 + 2, first * 6 + 5);
  const score = colony.response(updated),
    density = crowding(previous, split.mother);
  $("splitEvidence").textContent =
    "The parent’s updated score was " +
    score.toFixed(4) +
    " (above 0.61). Crowding was " +
    density.toFixed(3) +
    " (below 5). A random division attempt found room for both daughters.";
  $("division").showModal();
  $("division").scrollTop = 0;
  $("splitTime").value = 1000;
  renderSplit();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) replay();
}
function actions() {
  $("watchDivision").onclick = () => watchDivision();
  $("scopeReplay").onclick = () => watchDivision(localId);
  $("splitReplay").onclick = replay;
  $("splitTime").oninput = () => {
    cancelAnimationFrame(replayID);
    renderSplit();
  };
  $("division").onclose = () => cancelAnimationFrame(replayID);
  new ResizeObserver(renderSplit).observe($("splitCanvas"));
  $("splitBranch").onclick = () => {
    $("division").close();
    pick(split.previous.ids[split.mother]);
    openTree(true);
  };
  $("showSplit").onclick = async () => {
    const { previous, frame, mother, first } = split;
    const parent = previous.ids[mother];
    $("division").close();
    tissue.resetCamera();
    const beforeCut =
      frame !== colony.frames[frame.t] &&
      ![frame.ids[first], frame.ids[first + 1]].every((id) =>
        colony.frames[frame.t].ids.includes(id),
      );
    await seek(beforeCut ? previous.t : frame.t);
    pick(parent);
    const a = current().ids.indexOf(beforeCut ? parent : frame.ids[first]);
    if (a >= 0 && current().n > 12) {
      tissue.zoom = Math.min(10, Math.max(2.7, 0.09 * step));
      tissue.locate(a);
    }
    if (beforeCut)
      hint(
        "A daughter was excised on the birth step. Showing the parent just before division.",
      );
    $("stage").scrollIntoView({ block: "center" });
  };
  $("playPause").onclick = pauseOrRun;
  $("restartSim").onclick = () => init(colony.index, true);
  $("position").oninput = (e) => seek(Number(e.target.value));
  $("view").onchange = () => refresh();
  $("inspectMode").onclick = () => setTool(false);
  $("cutMode").onclick = () => {
    setTool(true);
    if (matchMedia("(max-width:800px)").matches && cutting)
      $("stage").scrollIntoView({ block: "start", behavior: "instant" });
  };
  $("traceGrowth").onclick = () => {
    const injury = colony.injuries.filter((e) => e.t < step).at(-1);
    if (!injury) return;
    const f = current();
    const missing = injury.positions;
    let best = null,
      cost = Infinity;
    for (let j = 0; j < f.n; j++) {
      const a = colony.nodes[f.ids[j]];
      if (a.born <= injury.t) continue;
      let v = j * 6;
      for (const [x, y] of missing) {
        const d = (f.values[v] - x) ** 2 + (f.values[v + 1] - y) ** 2;
        if (d < cost) {
          cost = d;
          best = a.id;
        }
      }
    }
    if (best && cost < 0.05 ** 2) {
      pick(best);
      openTree(true);
    } else
      hint(
        "No new cells near the cut yet. Play a little longer and try again.",
      );
  };
  $("tryCut").onclick = preset;
  $("lessonCut").onclick = async () => {
    if ((await preset()) === false) return;
    $("experiment").scrollIntoView();
  };
  $("apply").onclick = apply;
  $("cancelCut").onclick = () => setTool(false);
  $("pen").onclick = () => mode("pen");
  $("loop").onclick = () => mode("loop");
  $("radius").oninput = (e) => {
    tissue.radius = +e.target.value / 100;
    $("brushValue").value = tissue.radius.toFixed(2);
    tissue.render();
  };
  $("brushValue").value = "0.13";
  all("[data-cut]").forEach(
    (b) => (b.onclick = () => tissue.preset(b.dataset.cut)),
  );
  $("undo").onclick = () => {
    tissue.layers.pop();
    tissue.refresh();
  };
  $("clear").onclick = () => tissue.clear();
  $("openTree").onclick = () => openTree(false);
  $("branch").onclick = () => openTree(liveId() !== 1);
  $("allTree").onclick = () => switchTree(false);
  $("nearTree").onclick = () => switchTree(true);
  $("treeHome").onclick = () => {
    large.reset();
    large.render();
  };
  $("treeIn").onclick = () => large.zoom(1.6);
  $("treeOut").onclick = () => large.zoom(1 / 1.6);
  $("csv").onclick = $("saveTree").onclick = csv;
  $("jump").onclick = async () => {
    const a = colony.nodes[liveId()];
    $("tree").close();
    tissue.resetCamera();
    await seek(a.born);
    $("experiment").scrollIntoView({ block: "center" });
  };
  $("find").onclick = () => {
    const i = genealogy.family;
    $("tree").close();
    if (liveId() !== 1) tissue.locate(current().ids.findIndex((id) => i[id]));
    $("experiment").scrollIntoView({ block: "center" });
  };
  $("smaller").onclick = () => tissue.scaleBy(1 / 1.55);
  $("larger").onclick = () => tissue.scaleBy(1.55);
  $("recenter").onclick = () => {
    tissue.resetCamera();
    tissue.render();
  };
  $("choose").onclick = () => {
    play(false);
    $("search").value = "";
    filter();
    $("library").showModal();
    $("library").scrollTop = 0;
    $("specimens").scrollTop = 0;
    $("search").focus({ preventScroll: true });
  };
  function filter() {
    let n = 0;
    all("#specimens button").forEach((b) => {
      b.hidden = !b.dataset.label.includes(
        $("search").value.trim().toLowerCase(),
      );
      if (!b.hidden) n++;
    });
    $("specimens").dataset.empty = n === 0 ? "No matching specimens." : "";
  }
  $("search").oninput = filter;
  all("[data-close]").forEach(
    (b) => (b.onclick = () => b.closest("dialog").close()),
  );
  all("dialog").forEach(
    (d) =>
      (d.onclick = (e) => {
        if (e.target === d) d.close();
      }),
  );
  document.addEventListener("visibilitychange", () => {
    next = 0;
    schedule();
  });
  document.addEventListener("keydown", (e) => {
    if (
      e.key === "Escape" &&
      cutting &&
      !document.querySelector("dialog[open]")
    )
      setTool(false);
    if (
      e.code === "Space" &&
      e.target === document.body &&
      !document.querySelector("dialog[open]")
    ) {
      e.preventDefault();
      pauseOrRun();
    }
  });
  // Wait for the center of the tissue to be visible, even on a short screen.
  new IntersectionObserver(
    ([entry]) => {
      const inView = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      if (visible === inView) return;
      visible = inView;
      next = 0;
      schedule();
    },
    { threshold: [0, 0.5] },
  ).observe($("stage"));
  new IntersectionObserver(([e]) => {
    nearVisible = e.isIntersecting;
    updateDiagram();
  }).observe($("neighbors"));
  new ResizeObserver(() => {
    if (ready) {
      refresh();
      treeDraw();
    }
  }).observe($("workspace"));
  window.addEventListener("resize", () => {
    treeDraw();
    updateDiagram();
  });
  $("pickLocal").onclick = () => {
    const a = current();
    localId = a.ids[(a.ids.indexOf(localId) + Math.floor(a.n * 0.4) + 1) % a.n];
    updateDiagram();
  };
  $("neighbors").onclick = (e) => {
    if (!diagram) return;
    const [x, y] = point(e, $("neighbors"));
    const h = diagram.hits.find((v) => Math.hypot(x - v.x, y - v.y) < 18);
    if (h) {
      localId = h.id;
      updateDiagram();
    }
  };
  all(".lesson details").forEach(
    (d, i) =>
      (d.ontoggle = () => {
        if (!d.open) return;
        lesson = i;
        all(".lesson details").forEach((other) => {
          if (other !== d) other.open = false;
        });
        updateDiagram();
      }),
  );
}
async function load(url) {
  const r = await fetch("data/" + url);
  if (!r.ok) throw new Error("Unavailable data: " + url);
  return r;
}
async function boot() {
  const [specs, binary, laws, pics, dyes] = await Promise.all(
    [
      "specimens.json",
      "tissue.wasm",
      "response.bin",
      "previews.bin",
      "colors.bin",
    ].map(load),
  );
  items = await specs.json();
  palettes = readPalettes(await dyes.arrayBuffer(), items.length);
  thumbs = new Uint8Array(await pics.arrayBuffer());
  colony = new Colony(await binary.arrayBuffer(), await laws.arrayBuffer());
  gallery();
  actions();
  init(0);
}
boot().catch((err) => {
  console.error(err);
  $("loading").textContent =
    "This experiment needs WebAssembly and an HTTP connection. Reload to try again.";
});
