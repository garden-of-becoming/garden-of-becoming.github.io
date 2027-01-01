import { thumbnail, readGallery } from "../figures.js";
const $ = (id) => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const fmt = (x, n = 3) => x.toFixed(n).replace("-", "−"),
  pair = (p) => "(" + p.map((x) => fmt(x)).join(", ") + ")";
const mint = "#8ee5cf",
  gold = "#fec684",
  pale = "#c3d5ec";
const kernel = (d, R) => Math.max(0, 1 - (d / R) ** 2) ** 3;
const length = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
// Same tensor-product cubic B-spline layout as the simulation. F is a
// desired drive. It is not the displacement in this update.
function response(h, bank) {
  const knots = h.map((v) => {
    const x = clamp((v / bank[2] + 1) * 0.5) * 18,
      u = Math.min(17, Math.floor(x)),
      a = x - u,
      b = 1 - a;
    return [
      u,
      [
        b ** 3 / 6,
        (4 - 6 * a * a + 3 * a ** 3) / 6,
        (4 - 6 * b * b + 3 * b ** 3) / 6,
        a ** 3 / 6,
      ],
    ];
  });
  const [[u, x], [v, y]] = knots;
  return [0, 1].map((k) => {
    let f = 0;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++)
        f += x[i] * y[j] * bank[6 + ((u + i) * 21 + v + j) * 2 + k];
    return f;
  });
}
function evaluate(points, R, a, mix, bank) {
  const [p, ...neighbors] = points;
  let gx = 0,
    gy = 0,
    sum = 0;
  for (const q of points) {
    q.d = length(p, q);
    q.w = kernel(q.d, R);
    q.rho = points.reduce((s, t) => s + kernel(length(q, t), R), 0);
    q.press = q.d > 0 ? Math.max(0, R - q.d) ** 2 : 0;
    gx += ((p.x - q.x) * q.press) / (q.d + 1e-7);
    gy += ((p.y - q.y) * q.press) / (q.d + 1e-7);
    sum += q.w / q.rho;
  }
  for (const q of points) q.share = q.w / q.rho / sum;
  const mean = (k) =>
    mix ? points.reduce((s, t) => s + t.share * t[k], 0) : p[k];
  const g = Math.hypot(gx, gy) + 1e-9;
  const P = [gx, gy].map((v) => (v * Math.log1p(233 * g)) / g);
  const e = 1 - smooth((a - 42) / 8),
    q = smooth((a - 50) / 6);
  const next = ["u", "v"].map(
    (k, i) =>
      p[k] +
      (1 - 0.994 * q) * (mean(k) - p[k]) +
      (e + 0.002 * q) * Math.tanh(0.6 * P[i]) -
      0.01 * e * p[k],
  );
  const F = response(next, bank);
  const excite = 0.6 * p.A + 0.4 * mean("A");
  const dA =
    0.095 * (1 / (1 + Math.exp(-26 * (excite - 1.31 * p.I - 0.06))) - p.A);
  const dI = 0.145 * (p.A - p.I) + 0.815 * (mean("I") - p.I);
  return { P, next, F, dA, dI, count: neighbors.filter((q) => q.w > 0).length };
}
function surface(canvas) {
  const { width: w, height: h } = canvas.getBoundingClientRect(),
    ratio = Math.min(3, devicePixelRatio || 1);
  if (
    canvas.width !== Math.round(w * ratio) ||
    canvas.height !== Math.round(h * ratio)
  ) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const c = canvas.getContext("2d");
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, w, h);
  return { c, w, h };
}
function line(c, x, y, X, Y, col, width = 1) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(X, Y);
  c.strokeStyle = col;
  c.lineWidth = width;
  c.stroke();
}
function dot(c, x, y, r, color, outline) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
  if (outline) {
    c.lineWidth = 1;
    c.strokeStyle = outline;
    c.stroke();
  }
}
function arrow(c, x, y, X, Y, col) {
  const theta = Math.atan2(Y - y, X - x);
  line(c, x, y, X, Y, col, 2.3);
  for (const s of [-0.5, 0.5])
    line(
      c,
      X,
      Y,
      X - 10 * Math.cos(theta + s),
      Y - 10 * Math.sin(theta + s),
      col,
      2.3,
    );
}
function plot(id, points, R, force) {
  const { w, h, c } = surface($(id)),
    pad = force ? 51 : 34,
    L = w - pad - 12,
    H = h - 37,
    top = force ? R * R : 1;
  const X = (d) => pad + (L * d) / 0.24,
    Y = (v) => 12 + H * (1 - v / top);
  c.fillStyle = "#9bb1cd";
  c.font = "11px system-ui";
  c.textAlign = "center";
  for (let i = 0; i <= 4; i++) {
    const x = X(i * 0.06);
    line(c, x, 12, x, Y(0), "#1d3248");
    c.fillText(i ? fmt(i * 0.06, 2) : "0", x, Y(0) + 17);
  }
  for (const y of [0, 0.5, 1]) {
    line(c, pad, Y(top * y), X(0.24), Y(top * y), "#1d3248");
    c.textAlign = "right";
    c.fillText(fmt(y * top, force ? 4 : 1), pad - 7, Y(top * y) + 3);
  }
  c.setLineDash([3, 4]);
  line(c, X(R), 8, X(R), Y(0), "#81b9d2");
  c.setLineDash([]);
  c.fillText("R", X(R) - 4, 14);
  c.beginPath();
  for (let i = 0; i <= 150; i++) {
    const d = (0.24 * i) / 150;
    c.lineTo(X(d), Y(force ? Math.max(0, R - d) ** 2 : kernel(d, R)));
  }
  c.lineWidth = 1.6;
  c.strokeStyle = pale;
  c.stroke();
  for (const p of points.slice(1))
    if (p.d <= 0.24)
      dot(
        c,
        X(p.d),
        Y(force ? p.press : p.w),
        p.w ? 4 : 2.5,
        p.w ? p.color : "#577087",
        "#0b1724",
      );
}
function probe(bank) {
  let cells,
    active = 0,
    grab = -1,
    scale;
  const canvas = $("contactField"),
    buttons = [...$("ops").children];
  function reset() {
    let rng = 71;
    const rand = () =>
      (rng = (Math.imul(1664525, rng) + 1013904223) >>> 0) / 4294967296;
    cells = Array.from({ length: 75 }, (_, i) => {
      const x = i ? 0.35 * (rand() - 0.5) : 0.024,
        y = i ? 0.29 * (rand() - 0.5) : 0.008;
      const A = rand();
      return {
        x,
        y,
        A: i ? A : 0.39,
        I: i ? rand() * 0.55 : 0.23,
        u: i ? rand() * 18 - 9 : 2.1,
        v: i ? rand() * 18 - 9 : -1.7,
      };
    });
    for (const e of $("knobs").querySelectorAll("input[type=range]"))
      e.value = e.defaultValue;
    $("mix").checked = true;
    draw();
  }
  function draw() {
    const { c, w, h } = surface(canvas);
    scale = Math.min(w / 0.42, h / 0.36);
    const pts = cells.slice(0, +$("num").value),
      [p, ...others] = pts,
      R = +$("reach").value,
      age = +$("age").value,
      mix = $("mix").checked;
    $("numVal").value = pts.length;
    $("reachVal").value = fmt(R);
    $("ageVal").value = age;
    const { P, next, F, dA, dI, count } = evaluate(pts, R, age, mix, bank);
    const info = [
      [
        "Which cells count?",
        "Near contacts contribute most. The dashed circle marks the cutoff. The cell itself adds one to the sum.",
        "W(d) = max(0, 1 − d²/R²)³",
        "Σ W = " + fmt(p.rho),
      ],
      [
        "Where is there room?",
        "Each neighbor pushes away along the line of contact. The amber arrow shows their combined direction after rescaling.",
        "g = Σ (R − d)² ê     for 0 < d < R",
        "P = " + pair(P),
      ],
      [
        "What does the cell remember?",
        "At low maturity, neighbors strongly influence h. Move maturity past 56 to see the cell retain almost all of its own signal.",
        "h′ = h + mixing + pressure input − decay",
        "h′ = " + pair(next),
      ],
      [
        "How do signals steer motion?",
        "The arrow shows the target drive from the fitted lizard response. The cell approaches this drive gradually while pressure also moves it.",
        "h′ → 4 × 4 spline neighborhood → F",
        "F(h′) = " + pair(F),
      ],
      [
        "Why do spots separate?",
        "In spots mode a local activator reinforces itself. Inhibitor spreads faster and suppresses nearby activation. Try switching off mixing.",
        "ΔI = .145(A − I) + .815(Ī − I)",
        "ΔA = " + fmt(dA) + "     ΔI = " + fmt(dI),
      ],
    ][active];
    ["operator", "explain", "equation", "answer"].forEach(
      (id, i) => ($(id).textContent = info[i]),
    );
    $("senseCount").textContent =
      count + (count === 1 ? " neighbor" : " neighbors");
    $("fieldKey").textContent =
      active === 4 ? "Color · activator A" : "Color · first signal h₁";
    const X = (q) => w / 2 + scale * q.x,
      Y = (q) => h / 2 - scale * q.y;
    const x = X(p),
      y = Y(p);
    c.setLineDash([4, 5]);
    dot(c, x, y, scale * R, "#38698416", "#80aecb");
    c.setLineDash([]);
    for (const q of others)
      if (q.w) {
        const strength =
          active === 1 ? q.press / (R * R) : active === 0 ? q.w : q.share;
        line(
          c,
          x,
          y,
          X(q),
          Y(q),
          "rgba(147,213,231," + (0.19 + strength * 0.78) + ")",
          1 + 2 * strength,
        );
      }
    for (const q of others) {
      const s = active === 4 ? q.A : (q.u + 9) / 18;
      q.color = "hsl(" + (212 - 186 * s) + " 68% 68%)";
      c.globalAlpha = q.w ? 1 : 0.39;
      dot(
        c,
        X(q),
        Y(q),
        Math.min(7, w / 58),
        q.color,
        q.w ? "#e3f1ff88" : null,
      );
    }
    c.globalAlpha = 1;
    dot(c, x, y, 11, "#12293a", "#effbff");
    dot(c, x, y, 7, "#f4f9ff");
    const vector = active === 1 ? P : active === 3 ? F : null;
    if (vector) {
      const n = Math.hypot(...vector),
        r = Math.min(w, h) * 0.23 * Math.tanh(2.4 * n);
      if (r > 8)
        arrow(c, x, y, x + (vector[0] * r) / n, y - (vector[1] * r) / n, gold);
    }
    plot("weightGraph", pts, R, false);
    plot("forceGraph", pts, R, true);
  }
  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left - r.width / 2) / scale,
      y: (r.top + r.height / 2 - e.clientY) / scale,
    };
  };
  function move(q, d) {
    q.x = clamp(d.x, -0.18, 0.18);
    q.y = clamp(d.y, -0.146, 0.146);
    draw();
  }
  canvas.onpointerdown = (e) => {
    if (grab !== -1) return;
    let min = 17 / scale;
    const t = pos(e);
    grab = 0;
    cells.slice(0, +$("num").value).forEach((q, i) => {
      const d = length(q, t);
      if (d < min) {
        min = d;
        grab = i;
      }
    });
    canvas.setPointerCapture(e.pointerId);
    move(cells[grab], t);
  };
  canvas.onpointermove = (e) => {
    if (grab >= 0 && canvas.hasPointerCapture(e.pointerId))
      move(cells[grab], pos(e));
  };
  canvas.onlostpointercapture = () => (grab = -1);
  canvas.onkeydown = (e) => {
    const delta = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
    }[e.key];
    if (!delta) return;
    e.preventDefault();
    move(cells[0], {
      x: cells[0].x + 0.008 * delta[0],
      y: cells[0].y + 0.008 * delta[1],
    });
  };
  buttons.forEach(
    (b, i) =>
      (b.onclick = () => {
        active = i;
        buttons.forEach((el, j) => el.setAttribute("aria-pressed", i === j));
        draw();
      }),
  );
  $("knobs").oninput = draw;
  $("resetProbe").onclick = reset;
  reset();
  new ResizeObserver(draw).observe(canvas);
}
function diagram(id, bud) {
  const c = $(id).getContext("2d");
  function cell(x, y, r, col) {
    dot(c, x, y, r, col + "29", col);
    dot(c, x, y, r * 0.55, col + "26");
    dot(c, x - 4, y + 3, r * 0.22, col);
  }
  cell(92, 88, 36, gold);
  arrow(c, 172, 88, 282, 88, pale);
  cell(350, 107, bud ? 36 : 30, bud ? gold : mint);
  cell(410, 64, bud ? 23 : 30, mint);
}
export function initGuide(items, thumbs, bank, play) {
  probe(bank);
  diagram("fission", false);
  diagram("budding", true);
  function card(points, label, note, onClick) {
    const btn = document.createElement("button"),
      canvas = document.createElement("canvas");
    canvas.width = canvas.height = 290;
    thumbnail(canvas, points);
    const text = document.createElement("span");
    text.textContent = label;
    const sub = document.createElement("small");
    sub.textContent = note;
    btn.append(canvas, text, sub);
    btn.onclick = onClick;
    return btn;
  }
  const iou = [97.4, 96.4, 94.7, 92.6, 91.6, 95.2];
  items.forEach((it, i) => {
    if (it.analytic)
      $("outlines").append(
        card(
          thumbs[i],
          it.title,
          iou[$("outlines").children.length] + "% IoU",
          () => play(i, 1),
        ),
      );
  });
  $("trialCut").onclick = () => play(0, 0, true);
  $("trialOff").onclick = () => play(0, 5, true);
  fetch(new URL("./data/effects.bin", import.meta.url))
    .then((r) => r.arrayBuffer())
    .then(readGallery)
    .then((pics) => {
      const names = [
        "Fitted colors",
        "No h mixing",
        "Self-made spots",
        "No A/I mixing",
      ];
      for (let k = 0; k < 2; k++) {
        const row = document.createElement("div"),
          copy = document.createElement("div");
        copy.innerHTML = k
          ? "<h3>Where do spots come from?</h3><p>Block activator and inhibitor exchange. The outline persists, but the spots disappear.</p>"
          : "<h3>What holds the shape together?</h3><p>Block mixing of both h signals. Cells still sense pressure, but the fitted silhouette breaks down.</p>";
        row.append(copy);
        for (const i of [2 * k, 2 * k + 1])
          row.append(
            card(pics[i], names[i], "Run from seed ↗", () =>
              play(0, [0, 2, 1, 4][i]),
            ),
          );
        $("effects").append(row);
      }
    })
    .catch(() => ($("effects").textContent = "Reload to view comparisons."));
}
