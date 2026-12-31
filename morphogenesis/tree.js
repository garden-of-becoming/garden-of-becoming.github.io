// Layout and hit testing are projections of the recorded genealogy.
export const status = (node, t) => (node.end <= t ? node.fate : "alive");
export const lineageTint = (i) =>
  "hsl(" +
  [178, 214, 158, 235, 190, 269, 35, 335][(i * 5 + Math.floor(i / 8)) % 8] +
  " 55% 71%)";
export function size(canvas) {
  const r = canvas.getBoundingClientRect(),
    s = Math.min(2, devicePixelRatio || 1);
  const w = Math.round(r.width * s),
    h = Math.round(r.height * s);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(s, 0, 0, s, 0, 0);
  return { ctx, w: r.width, h: r.height };
}
export function point(e, c) {
  const r = c.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
export function bindDrag(canvas, { start, move, finish, hover, exit }) {
  let key = null;
  canvas.onpointerdown = (e) => {
    if (key !== null || e.button !== 0) return;
    key = e.pointerId;
    canvas.setPointerCapture(key);
    start(point(e, canvas), e);
  };
  canvas.onpointermove = (e) => {
    if (key === e.pointerId) move(point(e, canvas), e);
    else if (key === null && hover) hover(point(e, canvas), e);
  };
  canvas.onpointercancel = canvas.onpointerup = (e) => {
    if (key !== e.pointerId) return;
    key = null;
    finish(point(e, canvas), e.type === "pointercancel");
  };
  canvas.onpointerleave = () => {
    if (exit) exit();
  };
}
export class Lineage {
  constructor(canvas, onPick, small) {
    this.canvas = canvas;
    this.small = small;
    this.pan = [0, 0];
    this.scale = 1;
    this.dots = [];
    let down, origin;
    bindDrag(canvas, {
      start: (p) => {
        down = p;
        origin = this.pan;
      },
      move: (p) => {
        if (!small && Math.hypot(p[0] - down[0], p[1] - down[1]) > 4) {
          this.pan = p.map((v, i) => origin[i] + v - down[i]);
          this.render();
        }
      },
      finish: (p, cancelled) => {
        if (!cancelled && Math.hypot(p[0] - down[0], p[1] - down[1]) < 5) {
          const hit = this.closest(p);
          if (hit) onPick(hit.id);
        }
      },
      hover: (p) => {
        const hit = this.closest(p);
        canvas.title = hit
          ? "Cell #" + hit.id + " · " + status(this.model.nodes[hit.id], this.t)
          : "Select a node";
      },
    });
    if (!small)
      canvas.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          this.zoom(Math.exp(-e.deltaY * 0.002), point(e, canvas));
        },
        { passive: false },
      );
  }
  closest(p) {
    let d = this.small ? 11 : 15,
      hit = null;
    for (const dot of this.dots) {
      let l = Math.hypot(p[0] - dot.x, p[1] - dot.y);
      if (l < d) {
        d = l;
        hit = dot;
      }
    }
    return hit;
  }
  reset() {
    this.scale = 1;
    this.pan = [0, 0];
  }
  zoom(f, anchor) {
    const q = Math.max(1, Math.min(24, this.scale * f));
    this.pan = this.pan.map(
      (v, i) =>
        v +
        (1 - q / this.scale) *
          ((anchor?.[i] ?? this.center[i]) - this.center[i] - v),
    );
    this.scale = q;
    if (q === 1) this.pan = [0, 0];
    this.render();
  }
  draw(model, t, selected, census, family = false) {
    Object.assign(this, { model, t, selected, census, family });
    this.render();
  }
  render() {
    const { model, t, selected, census, family, small } = this;
    if (!model) return;
    const { ctx: c, w, h } = size(this.canvas);
    if (w === 0 || h === 0) return;
    this.dots = [];
    c.clearRect(0, 0, w, h);
    const nodes = model.nodes,
      last = model.frames[t].total;
    const kids = (id) => nodes[id].children.filter((child) => child <= last);
    const parents = new Set();
    for (let id = selected; id; id = nodes[id].parent) parents.add(id);
    const height = h - (small ? 0 : 52),
      cx = w / 2,
      cy = height / 2;
    this.center = [cx, cy];
    const scale = this.scale;
    const limit = family ? 4 : Infinity;
    const start = family
      ? nodes[nodes[selected].parent]?.parent ||
        nodes[selected].parent ||
        selected
      : 1;
    const order = [],
      x = new Float32Array(last + 1),
      y = new Float32Array(last + 1);
    let leaves = 0,
      depth = 1;
    function visit(id, g) {
      const pair = kids(id);
      if (g < limit && pair.length) {
        for (const child of pair) visit(child, g + 1);
        x[id] = (x[pair[0]] + x[pair[pair.length - 1]]) * 0.5;
      } else x[id] = leaves++ + 0.5;
      order.push(id);
      y[id] = g;
      depth = Math.max(depth, g);
    }
    visit(start, 0);
    const reach = Math.min(w, height) * 0.47;
    c.save();
    c.translate(cx + this.pan[0], cy + this.pan[1]);
    c.scale(scale, scale);
    if (!family) {
      c.strokeStyle = "#8baec51c";
      c.lineWidth = 0.7 / scale;
      for (let j = 1; j <= 3; j++) {
        c.beginPath();
        c.arc(0, 0, (reach * j) / 3, 0, 2 * Math.PI);
        c.stroke();
      }
    }
    for (const id of order) {
      if (family) {
        x[id] = (x[id] / leaves - 0.5) * (w - 34);
        y[id] = (y[id] / depth - 0.5) * Math.max(50, height - 72);
      } else {
        const r = reach * Math.pow(y[id] / depth, 0.76);
        const a = (x[id] / leaves) * 2 * Math.PI - Math.PI * 0.5;
        x[id] = r * Math.cos(a);
        y[id] = r * Math.sin(a);
      }
      this.dots.push({
        id,
        x: cx + this.pan[0] + x[id] * scale,
        y: cy + this.pan[1] + y[id] * scale,
      });
    }
    const selectedBranch = (id) =>
      selected !== 1 && (parents.has(id) || census.family[id]);
    const group = [[], [], [], []];
    for (const id of order)
      if (id !== start) {
        group[
          selectedBranch(id)
            ? 3
            : !census.live[id]
              ? 0
              : nodes[id].clone % 3 === 0
                ? 2
                : 1
        ].push(id);
      }
    for (let j = 0; j < 4; j++) {
      c.beginPath();
      for (const id of group[j]) {
        const p = nodes[id].parent;
        const dx = x[p],
          dy = y[p];
        c.moveTo(dx, dy);
        if (family)
          c.bezierCurveTo(
            dx,
            (dy + y[id]) * 0.5,
            x[id],
            (dy + y[id]) * 0.5,
            x[id],
            y[id],
          );
        else {
          const a = Math.atan2(y[id], x[id]),
            r = Math.hypot(dx, dy);
          if (p !== start) {
            const b = Math.atan2(dy, dx);
            c.arc(0, 0, r, b, a, Math.sin(a - b) < 0);
          }
          c.lineTo(x[id], y[id]);
        }
      }
      c.lineWidth =
        (j === 3 ? 1.7 : family ? 1.2 : small ? 0.68 : 0.89) / Math.sqrt(scale);
      c.strokeStyle = ["#50658383", "#91b6e5b0", "#84d5d1c7", "#ffd795"][j];
      c.stroke();
    }
    // Draw the tips and path markers in screen space for legibility at all zooms.
    c.restore();
    for (const d of this.dots) {
      if (d.id === selected) continue;
      const node = nodes[d.id],
        s = status(node, t),
        path = parents.has(d.id);
      if (!family && !path && s === "division" && scale < 2) continue;
      c.fillStyle = path
        ? "#ffe3b7"
        : s === "cut"
          ? "#ff9878"
          : s === "death"
            ? "#687995"
            : s === "alive"
              ? "#92f4cf"
              : "#b2ceef";
      const r = family
        ? 5
        : path
          ? 2.2
          : Math.min(4, (small ? 0.97 : 1.65) * Math.sqrt(scale));
      c.beginPath();
      c.arc(d.x, d.y, r, 0, Math.PI * 2);
      c.fill();
    }
    const d = this.dots.find((p) => p.id === selected);
    c.fillStyle = "#ffdb9e";
    c.strokeStyle = "#ffdb9e";
    c.lineWidth = 1;
    c.beginPath();
    c.arc(d.x, d.y, small ? 3.4 : 6, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.arc(d.x, d.y, small ? 6 : 10, 0, Math.PI * 2);
    c.stroke();
    if (family) {
      c.textAlign = "center";
      c.fillStyle = "#e5efff";
      c.font = "12px Manrope, sans-serif";
      for (const d of this.dots) {
        if (
          w / leaves > 48 ||
          parents.has(d.id) ||
          nodes[d.id].parent === selected
        )
          c.fillText("#" + d.id, d.x, d.y - 14);
      }
    }
  }
}
