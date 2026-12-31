import { size, point, bindDrag, lineageTint } from "./tree.js";
const tau = 2 * Math.PI;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const sprites = new Map();
function color(a, i, mode, clone) {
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
  const u = clamp((a[i * 6 + 5] - 0.06) / 0.635);
  const q = Math.round(42 * u * u * (3 - 2 * u)) / 42;
  return (
    "rgb(" +
    [47 + 208 * q, 220 + 5 * q, 161 - 91 * q].map(Math.round).join(",") +
    ")"
  );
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
  if (sprites.size > 1400) sprites.clear();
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
export class TissueView {
  constructor(canvas, ui) {
    this.c = canvas;
    this.ui = ui;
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
    const data = this.f.values;
    return [
      this.cx + data[6 * i] * this.sc,
      this.cy - data[6 * i + 1] * this.sc,
    ];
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
  draw(f, nodes, mode, id, census, offset) {
    Object.assign(this, { f, nodes, mode, id, census, offset });
    this.render();
  }
  render() {
    if (!this.f) return;
    const { ctx: c, w, h } = size(this.c);
    const { f, nodes, id } = this;
    const sc = (this.sc =
      (this.zoom * Math.min(w, h)) /
      (0.148 + Math.min(f.t * 0.022, this.offset[2] - 0.148)));
    this.w = w;
    this.h = h;
    const cx = (this.cx = w / 2 + this.pan[0] - sc * this.offset[0]),
      cy = (this.cy = h / 2 + this.pan[1] + sc * this.offset[1]);
    const data = f.values;
    this.c.style.touchAction =
      this.ui.cutting() || this.zoom > 1 ? "none" : "pan-y";
    this.ui.magnification(this.zoom);
    c.clearRect(0, 0, w, h);
    let selected = null;
    const R = Math.max(1.7, 0.0116 * sc);
    const showFamily = id !== 1 && !this.ui.cutting();
    const shade = showFamily && this.census.live[id] > 0;
    for (let i = 0; i < f.n; i++) {
      const j = i * 6,
        x = cx + data[j] * sc,
        y = cy - data[j + 1] * sc;
      if (x < -R || y < -R || x > w + R || y > h + R) continue;
      const key = f.ids[i],
        highlight = this.census.family[key];
      const marked = this.marked.has(i) || this.partial?.has(i);
      if (key === id && showFamily) selected = [x, y];
      c.globalAlpha = shade && !highlight ? 0.28 : 1;
      const hue = marked
        ? "#ff836e"
        : shade && highlight
          ? "#ffda92"
          : color(data, i, this.mode, nodes[key].clone);
      c.drawImage(cell(hue), x - R, y - R, 2 * R, 2 * R);
    }
    c.globalAlpha = 1;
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
