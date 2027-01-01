import { paintTissue } from "./v1/pigment.js";
import { size, point, bindDrag, lineageTint } from "./tree.js";
const tau = 2 * Math.PI;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const sprites = new Map();
function color(a, i, mode, clone, pulse) {
  if (mode === "shape") {
    const x = Math.round(120 + 116 * Math.tanh(a[6 * i + 2] / 6));
    const y = Math.round(120 + 116 * Math.tanh(a[6 * i + 3] / 6));
    return (
      "rgb(" +
      [x, 88 + Math.round(y * 0.53), y]
        .map((v) => Math.round(v / 8) * 8)
        .join(",") +
      ")"
    );
  }
  if (mode === "age" || mode === "activator") {
    const v =
      Math.round(48 * clamp(mode === "age" ? a[6 * i + 4] / 147 : pulse[i])) /
      48;
    return (
      "rgb(" +
      [57 + 197 * v, 123 + 89 * v, 189 - 111 * v].map(Math.round).join(",") +
      ")"
    );
  }
  if (mode === "pulse") {
    const u = Math.round((50 * pulse[i]) / (0.22 + pulse[i])) / 50;
    return (
      "rgb(" +
      [36 + 218 * u, 83 + 119 * u, 124 - 16 * u].map(Math.round).join(",") +
      ")"
    );
  }
  if (mode === "family") return lineageTint(clone);
  if (mode === "signals") {
    const mix = [0.4, 0.55, 0.32];
    return (
      "rgb(" +
      mix
        .map(
          (v, k) =>
            Math.round(8 + 15 * (1 + Math.tanh(a[6 * i + 2 + k] / v))) * 6,
        )
        .join(",") +
      ")"
    );
  }
  // Only the fallback sprites use the small, bounded color cache.
  const rgb = a[i * 6 + 5];
  const key = ((rgb >> 12) & 3840) | ((rgb >> 8) & 240) | ((rgb >> 4) & 15);
  return "#" + key.toString(16).padStart(3, "0");
}
// Auxiliary state maps use a small number of CSS colors. Let Canvas
// canonicalize their rgb/hsl syntax once per distinct value.
const mappedColors = new Map();
function packedColor(c, hue) {
  if (!mappedColors.has(hue)) {
    c.fillStyle = hue;
    mappedColors.set(hue, parseInt(c.fillStyle.slice(1), 16));
  }
  return mappedColors.get(hue);
}
function cell(hue) {
  if (sprites.has(hue)) return sprites.get(hue);
  const img = document.createElement("canvas");
  img.width = img.height = 44;
  const c = img.getContext("2d");
  c.beginPath();
  c.arc(22, 22, 20, 0, tau);
  c.fillStyle = hue;
  c.fill();
  let g = c.createRadialGradient(15, 13, 0, 22, 22, 20);
  g.addColorStop(0, "#ffffff88");
  g.addColorStop(0.28, "#ffffff0a");
  g.addColorStop(0.68, "#08233321");
  g.addColorStop(0.78, "#03152b49");
  g.addColorStop(0.89, "#edfaff27");
  g.addColorStop(1, "#051026a0");
  c.fillStyle = g;
  c.fill();
  c.beginPath();
  c.arc(24, 25, 7, 0, tau);
  c.fillStyle = "#04172d33";
  c.fill();
  if (sprites.size > 4400) sprites.clear();
  sprites.set(hue, img);
  return img;
}
function inPolygon([x, y], path) {
  let hit = false;
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const [a, b] = path[i],
      [p, q] = path[j];
    if (b > y !== q > y && x < ((p - a) * (y - b)) / (q - b) + a) hit = !hit;
  }
  return hit;
}
// Pigment cells share one translucent lighting layer. Retain the exact
// 24-bit base color without caching thousands of nearly identical sprites.
function pigmentCell(c, x, y, r, rgb) {
  c.fillStyle = "#" + rgb.toString(16).padStart(6, "0");
  c.beginPath();
  c.arc(x, y, (r * 20) / 22, 0, tau);
  c.fill();
  c.drawImage(cell("transparent"), x - r, y - r, 2 * r, 2 * r);
}
export class TissueView {
  constructor(canvas, ui) {
    this.c = canvas;
    this.ui = ui;
    this.gaussian = false;
    this.showDivisions = true;
    this.radius = 0.13;
    this.kind = "pen";
    this.layers = [];
    this.marked = new Set();
    this.resetCamera();
    let start, last, old, drag;
    bindDrag(canvas, {
      start: (p, e) => {
        if (!this.f || ui.busy()) return;
        drag = true;
        start = last = p;
        old = this.pan;
        this.hover = null;
        ui.tip(null);
        if (ui.cutting()) {
          this.stroke = [];
          this.partial = new Set();
          if (this.kind === "pen") this.paint(p, p);
          this.stroke.push(p);
          this.render();
        }
      },
      move: (p) => {
        if (!drag) return;
        if (ui.cutting() && this.stroke) {
          if (this.kind === "pen") this.paint(last, p);
          this.stroke.push(p);
        } else if (!ui.cutting() && this.zoom > 1) {
          this.pan = p.map((v, i) => old[i] + v - start[i]);
        }
        last = p;
        this.render();
      },
      finish: (p, cancelled) => {
        if (!drag) return;
        drag = false;
        if (ui.cutting() && this.stroke) {
          if (!cancelled) {
            if (this.kind === "loop") {
              for (let i = 0; i < this.f.n; i++)
                if (inPolygon(this.pos(i), this.stroke)) this.partial.add(i);
            } else this.paint(last, p);
            if (this.partial.size) this.layers.push(this.partial);
          }
          this.stroke = null;
          this.partial = null;
          this.refresh();
        } else if (
          !cancelled &&
          !ui.cutting() &&
          Math.hypot(p[0] - start[0], p[1] - start[1]) < 7
        ) {
          const i = this.nearest(p);
          ui.select(i < 0 ? 1 : this.f.ids[i]);
        }
      },
      hover: (p) => {
        if (!this.f || ui.busy()) return;
        this.hover = p;
        if (ui.cutting()) this.render();
        else {
          let i = this.nearest(p);
          ui.tip(i < 0 ? null : this.f.ids[i], p);
        }
      },
      exit: () => {
        this.hover = null;
        ui.tip(null);
        if (this.f && ui.cutting()) this.render();
      },
    });
    canvas.addEventListener(
      "wheel",
      (e) => {
        if (!e.ctrlKey && !e.metaKey && this.zoom <= 1) return;
        e.preventDefault();
        this.scaleBy(Math.exp(-e.deltaY * 0.0025), point(e, canvas));
      },
      { passive: false },
    );
  }
  resetCamera() {
    this.pan = [0, 0];
    this.zoom = 1;
  }
  scaleBy(z, p) {
    if (!this.f) return;
    const old = this.zoom;
    this.zoom = clamp(this.zoom * z, 1, 12);
    if (p)
      this.pan = this.pan.map(
        (a, i) => a + (1 - this.zoom / old) * (p[i] - [this.cx, this.cy][i]),
      );
    else this.pan = this.pan.map((a) => (a * this.zoom) / old);
    if (this.zoom <= 1) this.resetCamera();
    this.render();
  }
  locate(i) {
    if (i === undefined) return;
    this.zoom = Math.max(2.7, this.zoom);
    this.pan = [0, 0];
    this.render();
    const p = this.pos(i);
    this.pan = [this.w / 2 - p[0], this.h / 2 - p[1]];
    this.render();
  }
  pos(i) {
    const j = 6 * i,
      data = this.f.values,
      a = this.amount;
    let x = data[j],
      y = data[j + 1];
    if (a < 1 && this.previous) {
      const k = 6 * this.f.origin[i],
        old = this.previous.values;
      x = old[k] * (1 - a) + x * a;
      y = old[k + 1] * (1 - a) + y * a;
    }
    return [this.cx + x * this.sc, this.cy - y * this.sc];
  }
  nearest(p) {
    let best = -1,
      min = Math.max(11, this.sc * 0.016);
    for (let i = 0; i < this.f.n; i++) {
      const [x, y] = this.pos(i),
        d = Math.hypot(x - p[0], y - p[1]);
      if (d < min) {
        min = d;
        best = i;
      }
    }
    return best;
  }
  paint(a, b) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    for (let i = 0; i < this.f.n; i++) {
      const [px, py] = this.pos(i),
        x = px - a[0],
        y = py - a[1],
        z = clamp((x * dx + y * dy) / (dx * dx + dy * dy || 1));
      if ((x - z * dx) ** 2 + (y - z * dy) ** 2 <= (this.radius * this.sc) ** 2)
        this.partial.add(i);
    }
  }
  preset(mode) {
    let s = new Set();
    const { n, values, x, y } = this.f;
    for (let i = 0; i < n; i++) {
      const u = values[i * 6] - x,
        v = values[i * 6 + 1] - y;
      if (
        mode === "center"
          ? u * u + v * v < 0.245 * 0.245
          : u > (mode === "right" ? 0.2 : 0)
      )
        s.add(i);
    }
    if (s.size) this.layers.push(s);
    this.refresh();
  }
  clear() {
    this.layers = [];
    this.stroke = null;
    this.partial = null;
    this.hover = null;
    this.refresh();
  }
  refresh() {
    this.marked = new Set(this.layers.flatMap((set) => [...set]));
    if (this.f) {
      this.ui.marks(this.marked.size, this.layers.length);
      this.render();
    }
  }
  draw(
    f,
    nodes,
    mode,
    id,
    census,
    previous,
    trailsOn,
    progress = 1,
    running = false,
  ) {
    Object.assign(this, {
      f,
      nodes,
      mode,
      id,
      census,
      previous,
      trailsOn,
      running,
    });
    this.interpolate(progress);
  }
  interpolate(progress) {
    this.progress = progress;
    const u = clamp(progress / 0.76);
    this.amount = u * u * (3 - 2 * u);
    this.render();
  }
  trails(c) {
    // Stay on the same ID. Stop at a division, with no spatial amplification.
    const { f, id } = this;
    c.save();
    c.lineCap = "round";
    c.lineJoin = "round";
    for (let i = 0; i < f.n; i++) {
      const key = f.ids[i],
        focus = key === id;
      if (id !== 1 && !this.census.family[key]) continue;
      if (!focus && key % 20 !== 0) continue;
      const first = Math.max(this.nodes[key].born, f.t - 24);
      if (first === f.t) continue;
      const [x, y] = this.pos(i);
      let j = i,
        span = 0;
      c.beginPath();
      c.moveTo(x, y);
      for (let t = f.t; t > first; t--) {
        j = this.ui.frame(t).origin[j];
        const v = this.ui.frame(t - 1).values;
        const u = this.cx + this.sc * v[6 * j],
          w = this.cy - this.sc * v[6 * j + 1];
        span = Math.max(span, Math.abs(x - u), Math.abs(y - w));
        c.lineTo(u, w);
      }
      if (span < 1.2 && !focus) continue;
      c.strokeStyle = "#061125b5";
      c.lineWidth = focus ? 4.5 : 2.8;
      c.stroke();
      c.strokeStyle = focus ? "#ffcf8f" : "#bce8ff";
      c.lineWidth = focus ? 2.4 : 1.25;
      c.stroke();
      c.fillStyle = "#edf8ff";
      c.beginPath();
      c.arc(x, y, focus ? 2.6 : 1.55, 0, tau);
      c.fill();
    }
    c.restore();
  }
  divisions(c, R) {
    const { f, previous, id, nodes, progress, running } = this;
    if (!previous || !f.births || this.ui.cutting()) return;
    const early = f.n <= 20;
    if (!running && !early && id === 1) return;
    c.save();
    for (let i = 0; i + 1 < f.n; i++) {
      const slot = f.origin[i];
      if (slot !== f.origin[i + 1] || nodes[f.ids[i + 1]].bud) continue;
      const parent = previous.ids[slot];
      const focus =
        id !== 1 && (id === parent || id === f.ids[i] || id === f.ids[i + 1]);
      if (
        (!running && !early && !focus) ||
        (id !== 1 && !focus && !this.census.family[parent])
      )
        continue;
      const old = [
        this.cx + previous.values[slot * 6] * this.sc,
        this.cy - previous.values[slot * 6 + 1] * this.sc,
      ];
      const a = this.pos(i),
        b = this.pos(i + 1);
      const fade = running && !focus ? clamp((1 - progress) * 4) : 1;
      c.globalAlpha = fade * (focus || early ? 1 : R > 6 ? 0.85 : 0.49);
      marks(c, old, a, b, R, this.amount);
      if (focus || f.n <= 3) {
        // Put the labels on opposite sides of the separation axis.
        labelPair(c, a, b, R, f.ids[i], f.ids[i + 1], this.amount);
      }
      i++;
    }
    c.restore();
  }
  render() {
    if (!this.f) return;
    const { ctx: c, w, h } = size(this.c);
    const { f, nodes, id } = this;
    const span = this.previous
      ? this.previous.span * (1 - this.amount) + f.span * this.amount
      : f.span;
    const sc = (this.sc = (this.zoom * Math.min(w, h)) / span);
    this.w = w;
    this.h = h;
    const cx = (this.cx = w / 2 + this.pan[0]),
      cy = (this.cy = h / 2 + this.pan[1]);
    const data = f.values;
    this.c.style.touchAction =
      this.ui.cutting() || this.zoom > 1 ? "none" : "pan-y";
    this.ui.magnification(this.zoom);
    c.clearRect(0, 0, w, h);
    let selected = null;
    const R = Math.max(
      f.v1 ? 1.18 : 1.7,
      (f.radius ?? (this.mode === "pigment" ? 0.0136 : 0.0116)) * sc,
    );
    const showFamily = id !== 1 && !this.ui.cutting();
    const shade = showFamily && this.census.live[id] > 0;
    const pigment = f.v1 && this.mode === "pigment";
    const smooth = this.gaussian;
    if (smooth) {
      const plain =
        pigment && !shade && !this.marked.size && !this.partial?.size;
      paintTissue(
        c,
        f,
        this.previous,
        this.amount,
        cx,
        cy,
        sc,
        plain
          ? null
          : (i) => {
              if (this.marked.has(i) || this.partial?.has(i)) return 0xff836e;
              const key = f.ids[i];
              const rgb = pigment
                ? data[i * 6 + 5]
                : packedColor(
                    c,
                    color(data, i, this.mode, nodes[key].clone, f.pulse),
                  );
              if (!shade) return rgb;
              return this.census.family[key]
                ? 0xffda92
                : (rgb & 0xfcfcfc) >>> 2;
            },
      );
      if (showFamily) {
        const i = f.ids.indexOf(id);
        if (i >= 0) selected = this.pos(i);
      }
    } else
      for (let i = 0; i < f.n; i++) {
        const [x, y] = this.pos(i);
        if (x < -R || y < -R || x > w + R || y > h + R) continue;
        const key = f.ids[i],
          highlight = this.census.family[key];
        const marked = this.marked.has(i) || this.partial?.has(i);
        if (key === id && showFamily) selected = [x, y];
        c.globalAlpha =
          shade && !highlight
            ? 0.28
            : this.trailsOn && !marked && !showFamily && !this.ui.cutting()
              ? 0.96
              : 1;
        const hue = marked
          ? this.bleach
            ? "#e9ebff"
            : "#ff836e"
          : shade && highlight
            ? "#ffda92"
            : pigment
              ? null
              : color(data, i, this.mode, nodes[key].clone, f.pulse);
        const born = nodes[key].born === f.t && f.t > 0;
        const r = born ? R * (1 - 0.21 * Math.sin(Math.PI * this.amount)) : R;
        if (born && this.amount < 1 && f.origin[i - 1] === f.origin[i])
          c.globalAlpha *= clamp(this.amount * 4);
        if (pigment && !marked && !(shade && highlight))
          pigmentCell(c, x, y, r, data[i * 6 + 5]);
        else c.drawImage(cell(hue), x - r, y - r, 2 * r, 2 * r);
      }
    c.globalAlpha = 1;
    if (this.trailsOn && !this.ui.cutting()) this.trails(c);
    if (this.showDivisions) this.divisions(c, R);
    if (selected) {
      c.strokeStyle = "#ffe3ad";
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(...selected, Math.max(8, 1.5 * R), 0, tau);
      c.stroke();
    }
    if (this.ui.cutting()) {
      c.lineWidth = 1.5;
      c.strokeStyle = "#ffbd98";
      c.fillStyle = "#ff875929";
      if (this.kind === "pen" && (this.hover || this.stroke)) {
        c.beginPath();
        c.arc(...(this.stroke?.at(-1) || this.hover), this.radius * sc, 0, tau);
        c.fill();
        c.stroke();
      }
      if (this.kind === "loop" && this.stroke) {
        c.beginPath();
        this.stroke.forEach((p) => c.lineTo(...p));
        c.closePath();
        c.fill();
        c.stroke();
      }
    }
  }
}
// The amber ring stays fixed at the last recorded position of the mother.
// Both daughter positions come from the same predecessor in the particle log.
function marks(c, old, a, b, r, amount) {
  c.save();
  c.strokeStyle = "#ffce87";
  c.lineWidth = r > 7 ? 1.7 : 1;
  c.beginPath();
  c.moveTo(...a);
  c.lineTo(...old);
  c.lineTo(...b);
  c.stroke();
  if (r > 5) c.setLineDash([4, 4]);
  c.beginPath();
  c.arc(...old, r * 1.28 + 1, 0, tau);
  c.stroke();
  c.setLineDash([]);
  c.globalAlpha *= clamp(amount * 2);
  c.strokeStyle = "#93fcdf";
  for (const p of [a, b]) {
    c.beginPath();
    c.arc(...p, r * 1.04, 0, tau);
    c.stroke();
  }
  c.restore();
}
function labelPair(c, a, b, r, idA, idB, amount) {
  if (amount < 0.35) return;
  c.save();
  c.globalAlpha *= clamp(3 * (amount - 0.35));
  const angle = Math.atan2(a[1] - b[1], a[0] - b[0]);
  c.font = "600 13px Manrope, sans-serif";
  c.textBaseline = "middle";
  c.textAlign = "center";
  c.lineWidth = 4;
  c.lineJoin = "round";
  for (const [p, id, sign] of [
    [a, idA, 1],
    [b, idB, -1],
  ]) {
    const label = "#" + id;
    const dx = Math.cos(angle) * sign,
      dy = Math.sin(angle) * sign;
    const x = p[0] + dx * (r + 10 + c.measureText(label).width / 2);
    const y = p[1] + dy * (r + 14);
    c.strokeStyle = "#071326";
    c.strokeText(label, x, y);
    c.fillStyle = "#beffed";
    c.fillText(label, x, y);
  }
  c.restore();
}
export function localDiagram(canvas, f, id, lesson) {
  const { ctx: c, w, h } = size(canvas);
  if (!w || !h) return;
  const i = f.ids.indexOf(id);
  if (i < 0) return;
  const x0 = f.values[6 * i],
    y0 = f.values[6 * i + 1],
    r = Math.min(w, h) * 0.321;
  c.clearRect(0, 0, w, h);
  const hits = [],
    cx = w / 2,
    cy = h / 2;
  for (let k = 0; k < 6; k++) {
    const a = ((k + 0.5) * Math.PI) / 3;
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
    c.strokeStyle = "#94bdd640";
    c.stroke();
  }
  c.beginPath();
  c.arc(cx, cy, r, 0, tau);
  c.setLineDash([4, 5]);
  c.strokeStyle = "#9cc5e6ac";
  c.stroke();
  c.setLineDash([]);
  let n = 0;
  for (let j = 0; j < f.n; j++)
    if (i !== j) {
      const u = (f.values[j * 6] - x0) / 0.105,
        v = (f.values[j * 6 + 1] - y0) / 0.105;
      const d = Math.hypot(u, v);
      if (d > 1.52) continue;
      const x = cx + u * r,
        y = cy - v * r;
      const inside = d < 1;
      if (inside) n++;
      hits.push({ x, y, id: f.ids[j] });
      if (inside) {
        c.beginPath();
        c.moveTo(cx, cy);
        c.lineTo(x, y);
        c.strokeStyle =
          "rgba(164,216,251," + (0.1 + 0.68 * (1 - d * d) ** 2) + ")";
        c.lineWidth = 1.15;
        c.stroke();
      }
      c.globalAlpha = inside ? 1 : 0.21;
      const hue =
        lesson === 1
          ? color(f.values, j, "signals")
          : lesson === 3
            ? "#f1ae93"
            : "#82d7d2";
      c.drawImage(
        cell(hue),
        x - r * 0.077,
        y - r * 0.077,
        r * 0.154,
        r * 0.154,
      );
    }
  c.globalAlpha = 1;
  c.drawImage(
    cell("#ffdc9e"),
    cx - r * 0.096,
    cy - r * 0.096,
    r * 0.192,
    r * 0.192,
  );
  c.fillStyle = "#e6ecfa";
  c.font = "13px Manrope, sans-serif";
  c.textAlign = "center";
  c.fillText("Cell #" + id, cx, 18);
  return { hits, n };
}

// Replay one recorded transition. Both panels share the same physical scale
// and orientation. Only the right-hand view interpolates between steps.
export function drawDivision(canvas, record, mode, nodes, phase) {
  const { ctx: c, w, h } = size(canvas);
  if (!w || !h) return;
  const { previous, frame, mother, first, second = first + 1 } = record;
  const xy = (f, i) => [f.values[i * 6], -f.values[i * 6 + 1]];
  const old = xy(previous, mother),
    a = xy(frame, first),
    b = xy(frame, second);
  const mid = a.map((x, k) => (x + b[k]) / 2);
  const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const border = w * 0.34;
  const scale = Math.min(
    (w - border - 86) / Math.max(0.045, d + 0.019),
    (h - 56) / Math.max(0.065, d + 0.026),
    3600,
  );
  const r = Math.max(
    8,
    Math.min(scale * 0.0106, scale * d * 0.405, border * 0.23),
  );
  const left = [border / 2, h / 2 - 8];
  const map = (p) =>
    p.map((v, k) => (k ? h / 2 : (w + border) / 2) + (v - mid[k]) * scale);
  const origin = map(old);
  const mix = (p, q) => p.map((x, k) => x + (q[k] - x) * phase);
  const one = map(mix(old, a)),
    two = map(mix(old, b));
  const sprite = (f, i) =>
    cell(color(f.values, i, mode, nodes[f.ids[i]].clone, f.pulse));
  const circle = (img, p, radius) =>
    c.drawImage(img, p[0] - radius, p[1] - radius, radius * 2, radius * 2);
  c.clearRect(0, 0, w, h);
  c.save();
  c.strokeStyle = "#9db6df42";
  c.beginPath();
  c.moveTo(border, 0);
  c.lineTo(border, h);
  c.stroke();
  const parent = sprite(previous, mother);
  circle(parent, left, r);
  c.strokeStyle = "#ffce87";
  c.lineWidth = 1.6;
  c.beginPath();
  c.arc(...left, r * 1.16, 0, tau);
  c.stroke();
  c.font = "600 13px Manrope, sans-serif";
  c.textAlign = "center";
  c.fillStyle = "#ffda9e";
  c.fillText("#" + previous.ids[mother], left[0], left[1] + r + 24);
  c.beginPath();
  c.rect(border, 0, w - border, h);
  c.clip();
  c.globalAlpha = 0.17;
  for (let j = 0; j < frame.n; j++) {
    if (frame.origin[j] === mother) continue;
    const p = map(mix(xy(previous, frame.origin[j]), xy(frame, j)));
    if (p[0] < border - r || p[0] > w + r || p[1] < -r || p[1] > h + r)
      continue;
    circle(sprite(frame, j), p, r);
  }
  c.globalAlpha = 1;
  if (phase < 0.01) circle(parent, origin, r);
  else {
    circle(sprite(frame, first), one, r);
    c.globalAlpha = clamp(phase * 4);
    circle(sprite(frame, second), two, r);
    c.globalAlpha = 1;
  }
  marks(c, origin, one, two, r, phase);
  labelPair(c, one, two, r, frame.ids[first], frame.ids[second], phase);
  c.restore();
}

// Header-free view for the garden. Follow the two real daughters out of
// their parent's position, interpolating between consecutive physics steps.
export function drawPreview(canvas, from, to = from, amount = 0) {
  const side = canvas.width;
  const c = canvas.getContext("2d");
  const t = from.t + amount;
  // Keep the preview camera synchronized with the interactive colony.
  const span = from.v1
    ? from.span * (1 - amount) + to.span * amount
    : t < 60
      ? 0.155 + 2.835 * Math.sin(((t / 60) * Math.PI) / 2) ** 1.38
      : t < 140
        ? 2.34 + 0.65 * (0.5 + 0.5 * Math.cos(((t - 60) * Math.PI) / 80))
        : 2.34;
  const scale = side / span;
  const R = (from.radius ?? 0.0136) * scale;
  const u = amount * amount * (3 - 2 * amount);
  c.clearRect(0, 0, side, side);
  if (from.v1) {
    paintTissue(c, to, from === to ? null : from, u, side / 2, side / 2, scale);
    return;
  }
  for (let i = 0; i < to.n; i++) {
    const j = 6 * i,
      k = from === to ? j : 6 * to.origin[i];
    const x = side / 2 + scale * (from.values[k] * (1 - u) + to.values[j] * u);
    const y =
      side / 2 - scale * (from.values[k + 1] * (1 - u) + to.values[j + 1] * u);
    const sister = from !== to && i > 0 && to.origin[i - 1] === to.origin[i];
    const r = sister ? R * (0.76 + 0.24 * u) : R;
    const hue =
      u < 0.5
        ? color(from.values, k / 6, "pigment")
        : color(to.values, i, "pigment");
    if (sister) c.globalAlpha = Math.min(1, u * 3);
    c.drawImage(cell(hue), x - r, y - r, 2 * r, 2 * r);
    c.globalAlpha = 1;
  }
}
