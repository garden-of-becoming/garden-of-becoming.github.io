const $ = (id) => document.getElementById(id);

// Actual step-240 snapshots. These point samples never enter the simulation.
export function readGallery(buffer) {
  const data = new DataView(buffer),
    items = [];
  for (let offset = 0; offset < buffer.byteLength; ) {
    const n = data.getUint16(offset, true);
    offset += 2;
    items.push(new Uint8Array(buffer, offset, n * 5));
    offset += n * 5;
  }
  return items;
}
export function thumbnail(c, points) {
  const ctx = c.getContext("2d"),
    w = c.width,
    k = w / 256;
  ctx.clearRect(0, 0, w, w);
  const r = Math.max(1.2, k * (w > 220 ? 1.6 : 3.7));
  for (let i = 0; i < points.length; i += 5) {
    ctx.fillStyle =
      "rgb(" + points[i + 2] + "," + points[i + 3] + "," + points[i + 4] + ")";
    ctx.beginPath();
    ctx.arc(k * points[i], w - k * points[i + 1], r, 0, Math.PI * 2);
    ctx.fill();
    if (w > 220) {
      ctx.fillStyle = "#ffffff3d";
      ctx.beginPath();
      ctx.arc(
        k * points[i] - 0.3 * r,
        w - k * points[i + 1] - 0.33 * r,
        0.33 * r,
        0,
        2 * Math.PI,
      );
      ctx.fill();
    }
  }
}
const labels = ["Full growth", "Migration off", "Division off"];
const results = [
  [10, 86.05, 80.02, 74.35],
  [5, 90.4, 87.29, 84.66],
  [5, 93.48, 91.09, 92.04],
];
export function comparisons(thumbs, play) {
  const select = $("comparisonName");
  function draw() {
    const i = select.selectedIndex,
      scores = results[i];
    const box = $("comparison");
    box.replaceChildren();
    for (let k = 0; k < 3; k++) {
      const b = document.createElement("button"),
        canvas = document.createElement("canvas");
      b.className = "outcome";
      canvas.width = canvas.height = 620;
      thumbnail(canvas, thumbs[62 + 3 * i + k]);
      const value = scores[k + 1].toFixed(2) + "%";
      b.innerHTML =
        '<div class="label"><span>' +
        labels[k] +
        '</span><svg class="icon"><use href="#play"/></svg></div><div class="barScore"><i style="width:' +
        value +
        '"></i></div><strong>' +
        value +
        "</strong>";
      b.querySelector(".label").after(canvas);
      b.setAttribute(
        "aria-label",
        "Run " +
          select.options[i].text +
          " · " +
          labels[k] +
          ". Mean IoU " +
          value,
      );
      b.onclick = () => play(i, k);
      box.append(b);
    }
    $("cohort").textContent =
      "Mean shape IoU  ·  " + scores[0] + " runs  ·  Step 240";
  }
  select.onchange = draw;
  draw();
}

export function readCell(colony, f, id) {
  const slot = f.ids.indexOf(id);
  const j = slot * 6,
    rgb = f.values[j + 5];
  $("localName").textContent = "Cell #" + id;
  $("localStep").textContent = "Step " + f.t;
  const signal = f.values.slice(j + 2, j + 5);
  $("channels").innerHTML = Array.from(signal, (v, k) => {
    const w = Math.min(50, Math.abs(v) * 65);
    return (
      '<div><b style="left:' +
      (v < 0 ? 50 - w : 50) +
      "%;width:" +
      w +
      '%"></b><span>' +
      v.toFixed(3) +
      "</span></div>"
    );
  }).join("");
  $("pulseMeter").value = f.pulse[slot] / (0.22 + f.pulse[slot]);
  $("pulseValue").textContent = f.pulse[slot].toFixed(3);
  const path = $("microPath"),
    ctx = path.getContext("2d"),
    w = path.width,
    h = path.height;
  const points = [];
  let i = slot,
    dist = 0;
  for (let t = f.t; t >= Math.max(f.t - 24, colony.nodes[id].born); t--) {
    const a = colony.frames[t],
      x = a.values[i * 6],
      y = -a.values[i * 6 + 1];
    if (points.length) {
      const last = points.at(-1);
      dist += Math.hypot(x - last.x, y - last.y);
    }
    points.push({ x, y });
    if (t) i = a.origin[i];
  }
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = "#a0bad828";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x < w; x += 22) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = 8; y < h; y += 22) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y),
    mid = (a) => (Math.min(...a) + Math.max(...a)) / 2;
  const k = Math.min(
    (w - 18) / Math.max(0.012, Math.max(...xs) - Math.min(...xs)),
    (h - 18) / Math.max(0.006, Math.max(...ys) - Math.min(...ys)),
  );
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#96d6f7";
  ctx.beginPath();
  points.forEach(({ x, y }) =>
    ctx.lineTo(w / 2 + (x - mid(xs)) * k, h / 2 + (y - mid(ys)) * k),
  );
  ctx.stroke();
  ctx.fillStyle = "#c4f1ff";
  ctx.beginPath();
  ctx.arc(
    w / 2 + (xs[0] - mid(xs)) * k,
    h / 2 + (ys[0] - mid(ys)) * k,
    6,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  $("pathValue").textContent = dist.toFixed(4);
  $("pigments").innerHTML = [16, 8, 0]
    .map(
      (s, k) =>
        '<i title="' +
        ["Cyan", "Magenta", "Yellow"][k] +
        '" style="--amount:' +
        100 * (1 - ((rgb >> s) & 255) / 255) +
        '%"></i>',
    )
    .join("");
  const hex = "#" + rgb.toString(16).padStart(6, "0");
  $("swatch").style.background = hex;
  $("swatch").title = hex;
}
