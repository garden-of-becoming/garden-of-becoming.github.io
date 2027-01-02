import { Pedigree, createTree } from "./lineage.js?v=1";
const $ = (id) => document.getElementById(id),
  all = (s) => Array.from(document.querySelectorAll(s));
const controls = () =>
  document.querySelectorAll(
    "#volume button, #volume input, #volume select, #color-study button",
  );
const canvas = $("v-body"),
  ctx = canvas.getContext("2d");
const asset = (path) => new URL(path, import.meta.url);
async function read(path) {
  const r = await fetch(asset(path));
  if (!r.ok) throw new Error("Unable to load " + path);
  return new Uint8Array(await r.arrayBuffer());
}
const worker = new Worker(asset("worker.js?v=22"), { type: "module" });
let api,
  models,
  opening = false,
  visible = false,
  requestCavity = false;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const recordIds = new WeakMap(),
  pedigrees = new WeakMap(),
  pigments = new WeakMap(),
  tensors = new WeakMap();
let bleaching = false;
const fitOpacity = () =>
  colorMode() === "original" ||
  (isLocal() && key !== "bunny" && $("match").checked);
const colorMode = () => $("color").value;
let preferredColor = "original";
export function linkToView() {
  if ($("volume").hidden || !models) return;
  if (location.protocol === "file:") return;
  const url = new URL(location.href);
  url.hash = "volume";
  url.searchParams.set("scene", key);
  url.searchParams.set("color", colorMode());
  if (isLocal() && !$("exchange").checked) url.searchParams.set("mix", "off");
  else url.searchParams.delete("mix");
  if (isLocal() && !$("match").checked) url.searchParams.set("optics", "local");
  else url.searchParams.delete("optics");
  history.replaceState(null, "", url);
  document.querySelector(".skip").href = url.search + "#volume";
}
const isLocal = () => ["local", "previous", "spots"].includes(colorMode());
const channel = () => {
  const mixed = $("exchange").checked;
  if (colorMode() === "local") return mixed ? 8 : 11;
  return mixed ? 0 : 4;
};
const shapes = {
  lego: {
    Bucket: (x, y, z) => y < -0.53 && z > 0.0,
    Cab: (x, y, z) => y > 0.14 && z > 0.245,
    Rear: (x, y, z) => y > 0.45,
    "Left tread": (x, y, z) => x < -0.18 && z < -0.03 && z > -0.34,
  },
  chair: {
    Back: (x, y, z) => z > 0.45,
    "Front leg": (x, y, z) => z < -0.35 && y < 0 && x > 0.0,
    "Left side": (x) => x < -0.36,
    Seat: (x, y, z) => x * x + (y + 0.15) ** 2 + (z + 0.115) ** 2 < 0.25 ** 2,
  },
  hotdog: {
    "Left side": (x) => x < -0.38,
    "Right side": (x) => x > 0.38,
    Center: (x, y, z) => x * x + y * y + z * z < 0.235 ** 2,
    Rim: (x, y) => y < -0.54,
  },
  drums: {
    "Upper kit": (x, y, z) => z > 0.35,
    "Right side": (x) => x > 0.4,
    "Left side": (x) => x < -0.4,
    Center: (x, y, z) => x * x + y * y + z * z < 0.29 ** 2,
  },
  materials: {
    "Left column": (x) => x < -0.48,
    "Right column": (x) => x > 0.53,
    "Front row": (x, y) => y < -0.36,
    Center: (x, y) => x * x + y * y < 0.345 ** 2,
  },
  bunny: {
    Flank: (x) => x > 0.49,
    Cavity: (x, y, z) =>
      (x - 0.24) ** 2 + (y - 0.1) ** 2 + (z + 0.1) ** 2 < 0.18 ** 2,
    "Ear A": (x, y, z) => x > -0.425 && z > 0.752,
    "Ear B": (x, y, z) => x <= -0.425 && z > 0.752,
  },
};
const fmt = (n) => n.toLocaleString("en-US"),
  press = (b, v) => b.setAttribute("aria-pressed", String(v));
let key = "lego",
  mode = "single",
  busy = true,
  base,
  frames,
  mask,
  angle,
  tilt,
  zoom,
  cy,
  branch = false,
  brush = false,
  stroke,
  drag,
  hover,
  tracked = 0,
  focus = 0,
  trace = [],
  prepared = null,
  points = [],
  playing = false,
  rotating = false,
  request = 0,
  start = 0,
  prev = 0,
  drawn = -1,
  cut = "",
  auto = false;
const at = () => +$("timeline").value,
  step = () => (branch ? 384 + 2 * at() : 4 * at());
function lock(text = "") {
  busy = !!text;
  $("wait").hidden = !busy;
  $("wait").textContent = text;
  for (const b of controls()) b.disabled = busy;
  if (!busy) refresh();
}
function refresh() {
  if (!mask) return;
  const n = mask.reduce((s, v) => s + v, 0);
  $("go").disabled = busy || n === 0 || n === mask.length;
  $("go").textContent = branch ? "Repeat cut" : "Cut & simulate";
  $("msg").textContent = branch
    ? fmt(n) + " cells removed. Switch the rule to compare."
    : n
      ? fmt(n) + " cells marked in red."
      : brush
        ? "Drag through the tissue to mark a cut."
        : "Choose a cut or use the brush.";
  for (const b of all("#cuts button")) press(b, b.textContent === cut);
  for (const b of all("#views button")) {
    press(b, b.dataset.mode === mode);
    b.disabled = busy;
  }
  for (const b of all("#scenes button")) press(b, b.dataset.key === key);
  $("pigmentControls").hidden = !isLocal();
  $("matchLabel").hidden = key === "bunny" || mode !== "single";
  $("readout").hidden = isLocal();
  $("displayHint").textContent =
    colorMode() === "state"
      ? "Teal · surface   /   Gold · interior"
      : mode === "cells"
        ? "One point per cell"
        : mode === "solid"
          ? "Each ellipsoid shows the shape used for contact."
          : "One Gaussian per cell · live shape, fitted color";
  $("tryColor").textContent =
    key === "bunny" ? "Try spots ↗" : "Try local color ↗";
  $("arm").disabled = busy || bleaching;
  if (bleaching)
    $("msg").textContent =
      "Pigments cleared in the uncut tissue. Choose a cut to start a new run.";
  $("sizeLabel").textContent = mode === "solid" ? "Contour size" : "Splat size";
  $("width").disabled = busy || mode === "cells";
  $("factor").value = (+$("width").value / 100).toFixed(2) + "×";
  $("export").disabled = busy || mode !== "single";
  $("note").textContent = {
    spots:
      "The teal and gold pattern forms from contacts alone. Switch exchange off to compare. Bleach all resets color on the intact colony at step 384.",
    local:
      "Cells produce RGB from three signals exchanged with neighbors. The response was fitted offline. Choose Previous RGB for the earlier rule, or bleach the intact colony at step 384.",
    previous:
      "The earlier color rule mixes short-range signals. Switch to Local RGB to see how longer-lasting signals affect the same cells.",
    state:
      "Teal indicates high surface activity, gold indicates low activity. A new edge can induce a temporary surface.",
    original:
      "Original fit uses reference colors. Switch to Local RGB to see cells produce pigment during growth.",
  }[colorMode()];
}
function camera() {
  [angle, tilt, zoom, cy] = models[key].view;
  $("plane").value = -145;
  $("slice").checked = false;
  if (cut === "Cavity") {
    $("plane").value = 8;
    $("slice").checked = true;
    angle = tilt = 0;
  }
  if (cut === "Ear B") angle = 1.2;
  if (cut === "Bucket") angle = 1.28;
  if (cut === "Left tread") angle = -1.28;
}
const tree = createTree({
  scene: () => key,
  stop: () => {
    pause();
    rotate(false);
  },
  pick: (id) => {
    if (busy) return;
    pause();
    rotate(false);
    selectCell(id === 1 ? 0 : id);
    draw();
  },
  reveal: () => {
    $("whole").click();
    canvas.scrollIntoView({ block: "center" });
  },
  seek: (t) => {
    $("timeline").value = branch ? (t - 384) / 2 : t / 4;
    $("timeline").oninput();
    canvas.scrollIntoView({ block: "center" });
  },
});
function selectCell(id, example = false) {
  tracked = id;
  auto = example;
  traceCell(id);
}
function traceCell(id) {
  focus = id;
  trace = frames.map((f) => {
    let s = 0;
    for (let i = 0; i < f.length; i += 13) {
      if (id && recordIds.get(f)[i / 13] === id) return f[i + 7];
      s += f[i + 7];
    }
    return id ? NaN : s / (f.length / 13);
  });
}
// Colors are packed separately. A matched exchange-off trajectory is
// available at the same cell index in every frame, including after injury.
let seriesKey = "",
  series;
function colorGraph(g, r, w, h, k, X, Y) {
  const rgb = colorMode() !== "spots",
    source = channel();
  const cacheKey = [colorMode(), source, focus].join("/");
  if (seriesKey !== cacheKey || series.frames !== frames) {
    const cols = rgb ? [0, 1, 2] : [3];
    const curves = cols.map((ch) =>
      frames.map((f) => {
        const colors = pigments.get(f);
        let sum = 0,
          sq = 0;
        for (let j = 0; j < f.length / 13; j++) {
          const value = colors[14 * j + source + ch] / 255;
          if (focus && recordIds.get(f)[j] === focus) return value;
          sum += value;
          sq += value * value;
        }
        const n = f.length / 13,
          m = sum / n;
        return focus ? NaN : rgb ? m : Math.sqrt(Math.max(0, sq / n - m * m));
      }),
    );
    series = { frames, curves };
    seriesKey = cacheKey;
  }
  const traces = series.curves,
    colors = rgb ? ["#ff857d", "#82e8ad", "#7bb6ff"] : ["#ffd47b"];
  const y = (v) => Y(rgb || focus ? v : 2 * v);
  for (let a = 0; a < traces.length; a++) {
    r.lineWidth = (1.65 * w) / g.clientWidth;
    r.strokeStyle = colors[a];
    r.beginPath();
    let started = false;
    traces[a].forEach((v, i) => {
      if (!Number.isFinite(v)) {
        started = false;
        return;
      }
      if (started) r.lineTo(X(i), y(v));
      else r.moveTo(X(i), y(v));
      started = true;
    });
    r.stroke();
  }
  r.beginPath();
  r.strokeStyle = "#e3eef7";
  r.lineWidth = 1;
  r.moveTo(X(k), 0);
  r.lineTo(X(k), h);
  r.stroke();
  for (let a = 0; a < traces.length; a++) {
    const val = traces[a][k];
    if (!Number.isFinite(val)) continue;
    r.beginPath();
    r.arc(X(k), y(val), Math.min(5, (3 * w) / g.clientWidth), 0, 2 * Math.PI);
    r.fillStyle = colors[a];
    r.fill();
  }
  $("v-name").textContent = focus
    ? "Cell #" + focus
    : rgb
      ? "Mean pigment RGB"
      : "Pigment contrast";
  $("current").value = !Number.isFinite(traces[0][k])
    ? "Absent"
    : rgb
      ? traces.map((tr) => Math.round(255 * tr[k])).join(" · ")
      : traces[0][k].toFixed(3);
  $("caption").textContent =
    (rgb
      ? "Red, green and blue, before lighting. "
      : focus
        ? "Gold fraction in this cell. "
        : "Dye variation across cells, from 0 to 0.5. ") +
    (branch
      ? "Early steps are expanded."
      : "Select a cell to follow its pigment.");
  g.setAttribute("aria-label", $("v-name").textContent + " through time");
}
function graph() {
  const g = $("v-trace"),
    r = g.getContext("2d"),
    w = g.width,
    h = g.height,
    k = at();
  r.clearRect(0, 0, w, h);
  const X = (i) => 7 + (w - 14) * (branch ? Math.sqrt(i / 96) : i / 96),
    Y = (v) => h - 6 - (h - 12) * v;
  r.lineWidth = 1;
  for (const a of [0, 0.5, 1]) {
    r.strokeStyle = a === 0.5 ? "#455974" : "#233950";
    r.beginPath();
    r.moveTo(0, Y(a));
    r.lineTo(w, Y(a));
    r.stroke();
  }
  if (isLocal()) return colorGraph(g, r, w, h, k, X, Y);
  g.setAttribute("aria-label", "Surface activity over time");
  const grd = r.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, "#8feada");
  grd.addColorStop(1, "#ffb673");
  r.strokeStyle = grd;
  r.lineWidth = (2 * w) / g.clientWidth;
  r.beginPath();
  let go = false;
  trace.forEach((v, i) => {
    if (!Number.isFinite(v)) {
      go = false;
      return;
    }
    if (go) r.lineTo(X(i), Y(v));
    else r.moveTo(X(i), Y(v));
    go = true;
  });
  r.stroke();
  r.beginPath();
  r.strokeStyle = "#bccddf";
  r.lineWidth = 1;
  r.moveTo(X(k), 0);
  r.lineTo(X(k), h);
  r.stroke();
  if (Number.isFinite(trace[k])) {
    r.beginPath();
    r.arc(
      X(k),
      Y(trace[k]),
      Math.min(6, (4 * w) / g.clientWidth),
      0,
      2 * Math.PI,
    );
    r.fillStyle = "#f5fcff";
    r.fill();
  }
  $("v-name").textContent = focus ? "Cell #" + focus : "Mean surface activity";
  $("current").value = Number.isFinite(trace[k])
    ? trace[k].toFixed(2)
    : "Absent";
  $("caption").textContent = focus
    ? branch
      ? (auto ? "Example near the wound. " : "") +
        "Early steps are expanded. Select a cell to trace its state."
      : "Surface activity during growth."
    : "Select a cell in 3D or pick a branch in the tree.";
}
async function startScene(name, initial = false) {
  try {
    pause();
    rotate(false);
    lock("Growing " + models[name].label + "…");
    key = name;
    prepared = null;
    $("arm").value = "0";
    mode = "single";
    for (const opt of $("color").options)
      opt.disabled =
        name === "bunny" &&
        ["original", "local", "previous"].includes(opt.value);
    $("color").value = preferredColor;
    if ($("color").selectedOptions[0]?.disabled) $("color").value = "state";
    if (!initial) linkToView();
    $("width").value = 100;
    const [bank, u, rule, chroma] = await Promise.all([
      read(name + "/bank.bin"),
      name === "bunny" ? new Uint8Array() : read(name + "/display.bin"),
      name === "bunny" ? new Uint8Array() : read(name + "/pigment.bin"),
      name === "bunny" ? new Uint8Array() : read(name + "/chroma.bin"),
    ]);
    const p = api.reserveLook(u.length);
    if (u.length) new Uint8Array(api.memory.buffer, p, u.length).set(u);
    if (api.setLook() < 0) throw Error("Appearance data could not be read");

    const group = $("cuts");
    group.replaceChildren();
    for (const id of Object.keys(shapes[key])) {
      const b = document.createElement("button");
      b.textContent = id;
      b.onclick = () => reset(id);
      group.append(b);
    }
    worker.postMessage({ bank, rule, chroma }, [
      bank.buffer,
      rule.buffer,
      chroma.buffer,
    ]);
  } catch (error) {
    failed(error);
  }
}
function tool(on) {
  brush = on;
  hover = null;
  press($("paint"), on);
  canvas.classList.toggle("paint", on);
  $("brushRow").hidden = !on;
}
function reset(preset = "", keep = false) {
  pause();
  rotate(false);
  branch = false;
  bleaching = false;
  frames = base;
  stroke = false;
  cut = preset;
  tool(false);
  $("timeline").value = 96;
  const f = base[96];
  mask = new Uint8Array(f.length / 13);
  if (cut)
    for (let i = 0; i < mask.length; i++)
      mask[i] = +shapes[key][cut](f[i * 13], f[i * 13 + 1], f[i * 13 + 2]);
  if (!keep) camera();
  selectCell(0);
  refresh();
  draw();
}
function setView(id) {
  mode = id;
  refresh();
  draw();
}
function fit() {
  for (const c of [canvas, $("v-trace")]) {
    const d = Math.min(c === canvas ? 1.5 : 2, devicePixelRatio || 1);
    const w = Math.round(c.clientWidth * d),
      h = Math.round(c.clientHeight * d);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
  }
}
function prepare(f) {
  if (f === prepared) return;
  const ptr = api.reserveCells(f.length / 13);
  new Float32Array(api.memory.buffer, ptr, f.length).set(f);
  const cov = tensors.get(f);
  const t = api.reserveTensors(f.length / 13);
  new Float32Array(api.memory.buffer, t, cov.length).set(cov);
  api.prepare();
  prepared = f;
}
function colorFrame(f) {
  if (!isLocal()) {
    api.liveColor(0);
    return;
  }
  const n = f.length / 13,
    buf = pigments.get(f),
    offset = channel(),
    rgb = colorMode() !== "spots";
  const ptr = api.liveColor(n),
    v = new Float32Array(api.memory.buffer, ptr, 3 * n);
  let sum = 0,
    sq = 0;
  for (let i = 0; i < n; i++) {
    const j = 14 * i + offset,
      k = 3 * i;
    let t = rgb ? 0 : buf[j + 3] / 255;
    if (rgb) {
      v[k] = buf[j] / 255;
      v[k + 1] = buf[j + 1] / 255;
      v[k + 2] = buf[j + 2] / 255;
      t = (v[k] + v[k + 1] + v[k + 2]) / 3;
    } else {
      v[k] = 0.125 + 0.875 * t;
      v[k + 1] = 0.48 + 0.27 * t;
      v[k + 2] = 0.45 - 0.17 * t;
    }
    sum += t;
    sq += t * t;
  }
  $("contrast").value =
    (rgb ? "Tone" : "Dye") +
    " SD " +
    Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)).toFixed(3);
}
function args() {
  return [
    0,
    +fitOpacity(),
    +$("width").value / 100,
    +$("plane").value / 100,
    +$("slice").checked,
    0,
  ];
}
function viewScale() {
  return Math.min(canvas.width * 0.94, canvas.height * 0.94) * zoom;
}

function projection(f, plane, slab) {
  const w = canvas.width,
    h = canvas.height,
    C = Math.cos(angle),
    S = Math.sin(angle),
    A = Math.cos(tilt),
    B = Math.sin(tilt),
    z = viewScale();
  points = [];
  for (let i = 0; i < f.length; i += 13) {
    const x = f[i],
      y = f[i + 1],
      u = f[i + 2];
    if (y < plane || (slab && y > plane + 0.14)) continue;
    const v = -x * S + y * C,
      d = u * B - v * A,
      D = (6 * z) / (6 - d);
    points.push([
      w * 0.5 + D * (x * C + y * S),
      h * cy - D * (u * A + v * B),
      D,
      d,
      i / 13,
      f[i + 7],
      recordIds.get(f)[i / 13],
    ]);
  }
}
const layer = document.createElement("canvas"),
  layerCtx = layer.getContext("2d");
const palette = (e) => [247 - 139 * e, 162 + 63 * e, 74 + 134 * e];
function draw() {
  if (!frames || busy || $("volume").hidden) return;
  const f = frames[at()],
    n = f.length / 13,
    w = canvas.width,
    h = canvas.height;
  if (!w || !h) return;
  const model = pedigrees.get(frames);
  const tNow = step();
  let shown = tracked || 1;
  while (shown > model.frames[tNow].total) shown = model.nodes[shown].parent;
  if (shown !== (focus || 1)) traceCell(shown === 1 ? 0 : shown);
  const census = tree(model, tNow, shown);
  prepare(f);
  colorFrame(f);
  const config = args();
  projection(f, config[3], config[4]);
  const marked = !branch && at() === 96;
  const flags = new Uint8Array(api.memory.buffer, api.selection(), n);
  if (marked) flags.set(mask);
  else flags.fill(0);
  ctx.clearRect(0, 0, w, h);
  let label = "";
  if (mode !== "cells") {
    const q = playing || rotating || drag ? Math.min(1, 570 / h) : 1;
    const W = Math.round(w * q),
      H = Math.round(h * q);
    const cameraArgs = [W, H, W / 2, H * cy, viewScale() * q, angle, tilt];
    const p =
      mode === "solid"
        ? api.solid(...cameraArgs, ...config.slice(1, 5))
        : api.render(...cameraArgs, ...config);
    const raw = new Uint8ClampedArray(api.memory.buffer, p, W * H * 4);
    if (layer.width !== W || layer.height !== H) {
      layer.width = W;
      layer.height = H;
    }
    layerCtx.putImageData(new ImageData(raw, W, H), 0, 0);
    ctx.drawImage(layer, 0, 0, w, h);
    if (mode === "single") {
      const shown = api.rendered();
      label = "<br>" + fmt(shown) + (shown === 1 ? " splat" : " splats");
    }
  } else {
    const p = api.colorBuffer();
    const col = new Float32Array(api.memory.buffer, p, n * 3);
    points.sort((a, b) => a[3] - b[3]);
    for (const [x, y, D, d, i, e] of points) {
      const rgb =
        marked && mask[i]
          ? [255, 70, 92]
          : config[1] || isLocal()
            ? [255 * col[3 * i], 255 * col[3 * i + 1], 255 * col[3 * i + 2]]
            : palette(e);
      const r = 0.028 * D;
      ctx.fillStyle =
        "rgb(" +
        rgb.map((v) => Math.round(v * (0.92 + d * 0.21))).join(",") +
        ")";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#06101e60";
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.fillStyle = "#ffffff65";
      ctx.beginPath();
      ctx.arc(x - 0.3 * r, y - 0.38 * r, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function ring(x, y, r, color, line) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = line;
    ctx.stroke();
  }
  if (shown !== 1 && census.live[shown] > 0) {
    ctx.beginPath();
    ctx.fillStyle = "#ffcd6e";
    for (const [x, y, D, , , , id] of points) {
      if (!census.family[id] || id === shown) continue;
      const radius = Math.max(1.8, D * 0.012);
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
    }
    ctx.fill();
  }
  const t = shown !== 1 && points.find((pt) => pt[6] === shown);
  if (t) {
    ring(t[0], t[1], t[2] * 0.042, "#041022", 5);
    ring(t[0], t[1], t[2] * 0.042, "#ffffff", 2);
  }
  if (brush && hover)
    ring(
      hover[0],
      hover[1],
      (viewScale() * $("v-radius").value) / 100,
      "#ffabb9",
      2,
    );
  $("count").innerHTML = fmt(n) + (n === 1 ? " cell" : " cells") + label;
  $("v-step").value = "Step " + step();
  $("v-play").textContent = playing ? "Pause" : at() === 96 ? "Replay" : "Play";
  $("v-hint").textContent = brush
    ? "Drag to remove cells through the full depth"
    : branch
      ? 2 * at() + (bleaching ? " steps after bleach" : " steps after cut")
      : at() < 96
        ? "Growth from one cell"
        : "Drag to rotate · Click to inspect";
  graph();
}
function pause() {
  opening = false;
  playing = false;
  $("v-play").textContent = at() === 96 ? "Replay" : "Play";
}
function rotate(on) {
  rotating = on;
  press($("spin"), on);
  if (on) schedule();
}
function schedule() {
  if (!request && visible && (playing || rotating) && !document.hidden)
    request = requestAnimationFrame(tick);
}
function tick(t) {
  request = 0;
  if (busy || !visible) return;
  if (rotating && !drag) angle += Math.min(90, t - prev) * 0.00054;
  prev = t;
  if (playing) {
    const u = Math.max(0, Math.min(1, (t - start) / (branch ? 9000 : 8200)));
    $("timeline").value = Math.round(96 * u ** (branch ? 2.45 : 1.14));
    if (u === 1) pause();
  }
  if (rotating || drawn !== at() || !playing) {
    drawn = at();
    draw();
  }
  schedule();
}
function play() {
  opening = false;
  if (playing) {
    pause();
    draw();
    return;
  }
  if (!branch && mask.some(Boolean)) reset("", true);
  if (at() === 96) $("timeline").value = 0;
  tool(false);
  playing = true;
  hiddenAt = visible && !document.hidden ? 0 : performance.now();
  drawn = -1;
  start =
    performance.now() +
    (at() ? 0 : 250) -
    (branch ? 9000 : 8200) * (at() / 96) ** (1 / (branch ? 2.45 : 1.14));
  schedule();
}
function example(f) {
  // Use the exact cell featured in the cavity sequence below.
  // 3288 is the zero-based mature row, distinct from the birth ID.
  if (key === "bunny" && cut === "Cavity" && !mask[3288])
    return recordIds.get(base[96])[3288];
  const peak = new Float32Array(4097);
  for (const view of f.slice(1, 9))
    for (let i = 0; i < view.length; i += 13)
      if (view[i + 8] <= 4096)
        peak[view[i + 8]] = Math.max(peak[view[i + 8]], view[i + 7]);
  let id = 0,
    best = 0;
  const p = base[96],
    plane = +$("plane").value / 100,
    slab = $("slice").checked;
  const removed = [];
  for (let i = 0; i < mask.length; i++) if (mask[i]) removed.push(i * 13);
  for (let i = 0; i < p.length; i += 13) {
    if (
      mask[i / 13] ||
      p[i + 7] > 0.25 ||
      p[i + 1] < plane ||
      (slab && p[i + 1] > plane + 0.14)
    )
      continue;
    let loss = 0;
    for (const j of removed) {
      const q =
        ((p[j] - p[i]) ** 2 +
          (p[j + 1] - p[i + 1]) ** 2 +
          (p[j + 2] - p[i + 2]) ** 2) /
        0.0225;
      if (q < 1) loss += (1 - q) ** 3;
    }
    const s =
      (loss * (1 + 20 * peak[p[i + 8]] ** 3)) /
      (0.08 + Math.abs(p[i + 1] - plane));
    if (s > best) {
      best = s;
      id = p[i + 8];
    }
  }
  return id ? recordIds.get(p)[id - 1] : 0;
}
function simulate(bleach = false) {
  if (busy || (!bleach && $("go").disabled)) return;
  pause();
  rotate(false);
  tool(false);
  lock(bleach ? "Restoring pigment…" : "Simulating 192 steps after excision…");
  if (!visible && !$("volume").hidden)
    $("v-stage").scrollIntoView({ block: "center", behavior: "instant" });
  worker.postMessage({ mask, arm: bleach ? 0 : +$("arm").value, bleach });
}
worker.onmessage = ({ data }) => {
  if (data.error) {
    if (!base || (!branch && !mask?.some(Boolean)))
      failed(new Error(data.error));
    else {
      lock();
      $("msg").textContent = data.error;
    }
    return;
  }
  data.frames.forEach((f, i) => {
    recordIds.set(f, data.ids[i]);
    pigments.set(f, data.colors[i]);
    tensors.set(f, data.tensors[i]);
  });
  pedigrees.set(
    data.frames,
    new Pedigree(data.records, data.growing ? 384 : 576),
  );
  seriesKey = "";
  series = null;
  if (data.growing) {
    base = data.frames;
    frames = base;
    lock();
    if (requestCavity) {
      requestCavity = false;
      mode = "solid";
      reset("Cavity");
      simulate();
    } else {
      reset();
      if (!reduced()) {
        $("timeline").value = 0;
        draw();
        if (visible) play();
        else opening = true;
      }
    }
    return;
  }
  bleaching = !!data.bleach;
  if (bleaching) {
    cut = "";
    mask.fill(0);
    stroke = false;
  }
  const id = bleaching
    ? 0
    : branch && focus && recordIds.get(base[96]).includes(focus)
      ? focus
      : example(data.frames);
  frames = data.frames;
  branch = true;
  selectCell(id, true);
  $("timeline").value = 0;
  lock();
  draw();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) play();
};
worker.onerror = () =>
  lock(
    "Open this offline file in a browser with WebAssembly and workers enabled.",
  );
function exportPly() {
  pause();
  rotate(false);
  const config = args();
  prepare(frames[at()]);
  colorFrame(frames[at()]);
  const n = api.exportCloud(...config);
  if (!n) {
    $("msg").textContent = "The section is empty. Move the viewing plane.";
    return;
  }
  const props = [
    "x",
    "y",
    "z",
    "nx",
    "ny",
    "nz",
    "f_dc_0",
    "f_dc_1",
    "f_dc_2",
    ...Array.from({ length: 45 }, (_, i) => "f_rest_" + i),
    "opacity",
    "scale_0",
    "scale_1",
    "scale_2",
    "rot_0",
    "rot_1",
    "rot_2",
    "rot_3",
  ];
  const h = [
    "ply",
    "format binary_little_endian 1.0",
    "comment Garden of Becoming | V1.2 | " +
      models[key].label +
      " | step " +
      step(),
    "comment " + models[key].credit,
    "element vertex " + n,
    ...props.map((p) => "property float " + p),
    "end_header",
    "",
  ].join("\n");
  const bytes = new Uint8Array(api.memory.buffer, api.vertexData(), n * 248);
  const link = document.createElement("a");
  link.download = key + "-" + colorMode() + "-" + mode + "-" + step() + ".ply";
  link.href = URL.createObjectURL(
    new Blob([h, bytes], { type: "application/octet-stream" }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 15000);
}
$("export").onclick = exportPly;
$("seed").onclick = () => {
  reset("", true);
  $("whole").click();
  $("timeline").value = 0;
  play();
};
$("v-play").onclick = play;
$("timeline").oninput = () => {
  const k = at();
  pause();
  if (!branch && mask.some(Boolean)) {
    reset("", true);
    $("timeline").value = k;
  }
  tool(false);
  draw();
};
$("spin").onclick = () => {
  rotate(!rotating);
  draw();
};
$("home").onclick = () => {
  rotate(false);
  camera();
  draw();
};
$("width").oninput = () => {
  refresh();
  draw();
};
$("plane").oninput = () => {
  tool(false);
  draw();
};
$("slice").onchange = () => {
  tool(false);
  if ($("slice").checked && +$("plane").value === -145) $("plane").value = 3;
  draw();
};
$("whole").onclick = () => {
  $("plane").value = -145;
  $("slice").checked = false;
  draw();
};
$("tryColor").onclick = () => {
  $("color").value = key === "bunny" ? "spots" : "local";
  $("color").onchange();
};
$("color").onchange =
  $("exchange").onchange =
  $("match").onchange =
    (event) => {
      if (!event || event.target === $("color")) preferredColor = colorMode();
      linkToView();
      refresh();
      draw();
    };
$("arm").onchange = () => {
  if (branch) simulate();
};
$("clean").onclick = () => reset();
$("go").onclick = () => simulate();
$("bleach").onclick = () => simulate(true);
$("paint").onclick = () => {
  if (brush) {
    tool(false);
  } else {
    if (!stroke || branch || at() !== 96) reset("", true);
    pause();
    rotate(false);
    tool(true);
    $("plane").value = -145;
    $("slice").checked = false;
    stroke = true;
  }
  refresh();
  draw();
};
for (const b of all("#views button")) b.onclick = () => setView(b.dataset.mode);
for (const b of all("#scenes button"))
  b.onclick = () => startScene(b.dataset.key);
function point(e) {
  const r = canvas.getBoundingClientRect();
  return [
    ((e.clientX - r.left) * canvas.width) / r.width,
    ((e.clientY - r.top) * canvas.height) / r.height,
  ];
}
function mark(e, select) {
  hover = point(e);
  if (select) {
    const r = (viewScale() * $("v-radius").value) / 100;
    for (const [x, y, D, d, i] of points)
      if (Math.hypot(x - hover[0], y - hover[1]) <= r) mask[i] = 1;
    refresh();
  }
  draw();
}
canvas.onpointerdown = (e) => {
  if (busy || drag) return;
  canvas.setPointerCapture(e.pointerId);
  rotate(false);
  drag = [e.clientX, e.clientY, angle, tilt];
  if (brush) mark(e, true);
};
canvas.onpointermove = (e) => {
  if (busy) return;
  if (brush) {
    mark(e, !!drag);
    return;
  }
  if (!drag) return;
  angle = drag[2] - (e.clientX - drag[0]) * 0.009;
  tilt = drag[3] + (e.clientY - drag[1]) * 0.009;
  draw();
};
canvas.onpointerup = (e) => {
  if (
    !drag ||
    busy ||
    brush ||
    Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) > 5
  )
    return;
  const [x, y] = point(e);
  const p = points
    .filter((t) => Math.hypot(t[0] - x, t[1] - y) < Math.max(8, t[2] * 0.043))
    .sort((a, b) => b[3] - a[3])[0];
  if (p && p[6]) pause();
  selectCell(p?.[6] || 0);
  draw();
};
canvas.onlostpointercapture = () => {
  drag = null;
  draw();
};
canvas.onpointerleave = () => {
  if (hover) {
    hover = null;
    draw();
  }
};
canvas.onkeydown = (e) => {
  const d = {
    ArrowLeft: [-0.1, 0],
    ArrowRight: [0.1, 0],
    ArrowUp: [0, 0.1],
    ArrowDown: [0, -0.1],
  }[e.key];
  if (d) {
    angle += d[0];
    tilt += d[1];
    e.preventDefault();
    draw();
  }
};
let hiddenAt = 0;
function syncVisibility() {
  if (document.hidden || !visible) {
    if (!hiddenAt) hiddenAt = performance.now();
    cancelAnimationFrame(request);
    request = 0;
    return;
  }
  if (playing && hiddenAt) start += performance.now() - hiddenAt;
  hiddenAt = 0;
  if (opening && !busy) play();
  schedule();
}
document.addEventListener("visibilitychange", syncVisibility);
document.addEventListener("dimensionchange", () => {
  if ($("volume").hidden) {
    visible = false;
    syncVisibility();
  } else
    requestAnimationFrame(() => {
      fit();
      draw();
    });
});
const observer = new ResizeObserver(() => {
  fit();
  draw();
});
observer.observe(canvas);
observer.observe($("v-trace"));
fit();
function failed(error) {
  console.error(error);
  lock("Could not load this experiment. Reload the page to try again.");
}
$("replayCavity").onclick = () => {
  preferredColor = "state";
  $("volume").scrollIntoView({ block: "start", behavior: "instant" });
  requestCavity = true;
  startScene("bunny");
};
new IntersectionObserver(
  ([e]) => {
    visible =
      !$("volume").hidden && e.isIntersecting && e.intersectionRatio >= 0.4;
    syncVisibility();
  },
  { threshold: [0, 0.4] },
).observe($("v-stage"));
async function bootstrap() {
  const [module, list] = await Promise.all([
    read("splat.wasm?v=21"),
    read("scenes.json?v=21"),
  ]);
  models = JSON.parse(new TextDecoder().decode(list));
  const { instance } = await WebAssembly.instantiate(module, {
    wasi_snapshot_preview1: {
      fd_close: () => 8,
      fd_seek: () => 8,
      fd_write: () => 8,
    },
  });
  api = instance.exports;
  api._initialize();
  const requested = new URLSearchParams(location.search).get("scene");
  const color = new URLSearchParams(location.search).get("color");
  if (["state", "local", "previous", "spots", "original"].includes(color))
    preferredColor = color;
  const options = new URLSearchParams(location.search);
  $("exchange").checked = options.get("mix") !== "off";
  $("match").checked = options.get("optics") !== "local";
  await startScene(Object.hasOwn(models, requested) ? requested : "lego", true);
}
bootstrap().catch(failed);
