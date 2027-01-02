// Recorded V1 calibration positions and signals, six motion fields, and
// step-352 density masks. Slider positions are actual fits, never interpolated.
const $ = (id) => document.getElementById(id);
const mint = "#81e0c2",
  amber = "#ffb77c";
const cloud = $("fitCloud"),
  flow = $("fitFlow"),
  mask = $("fitMask");
const xy = (x, y, r) => [270 + r * x, 220 - r * y];
function point(c, x, y, r, color) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}
function arrow(c, p, q, color, width) {
  const phi = Math.atan2(q[1] - p[1], q[0] - p[0]),
    len = width > 3 ? 15 : 9;
  c.beginPath();
  c.moveTo(...p);
  c.lineTo(...q);
  for (const a of [phi - 0.49, phi + 0.49]) {
    c.moveTo(...q);
    c.lineTo(q[0] - len * Math.cos(a), q[1] - len * Math.sin(a));
  }
  c.lineWidth = width;
  c.strokeStyle = color;
  c.lineCap = "round";
  c.stroke();
}
function bitmap(target, grown) {
  const surface = document.createElement("canvas");
  surface.width = surface.height = 256;
  const c = surface.getContext("2d");
  const image = c.createImageData(256, 256);
  let hit = 0,
    total = 0;
  for (let i = 0; i < 65536; i++) {
    const bit = 128 >> (i % 8),
      a = target[i >> 3] & bit,
      b = grown && grown[i >> 3] & bit;
    if (!a && !b) continue;
    ++total;
    if (a && b) hit++;
    const color =
      a && b
        ? [96, 205, 181, 240]
        : b
          ? [176, 152, 242, 255]
          : [255, 183, 124, 255];
    image.data.set(color, 4 * i);
  }
  c.putImageData(image, 0, 0);
  return { surface, score: hit / total };
}
export async function startFitting() {
  const response = await fetch(new URL("./data/fit5.bin", import.meta.url));
  if (!response.ok) throw Error("Fitting records unavailable");
  const view = new DataView(await response.arrayBuffer());
  let pos = 2;
  const n = view.getUint16(0, true);
  const next = () => {
    const x = view.getFloat32(pos, true);
    pos += 4;
    return x;
  };
  const readMask = () => {
    const row = new Uint8Array(view.buffer, pos, 8192);
    pos += 8192;
    return row;
  };
  const cells = Array.from({ length: n }, () => ({
    x: next(),
    y: next(),
    h: next(),
    v: next(),
  }));
  const target = readMask(),
    silhouette = bitmap(target).surface;
  const fits = Array.from({ length: 6 }, () => {
    const vectors = cells.map(({ x, y }) => xy(x + next(), y + next(), 246));
    return { vectors, ...bitmap(target, readMask()) };
  });
  const indices = [];
  for (let j = 0; j < 28; j++) {
    const angle = (j * Math.PI * 2) / 28,
      r = j % 2 ? 0.255 : 0.333;
    let best = Infinity,
      id;
    cells.forEach((p, i) => {
      const d = Math.hypot(
        p.x - r * Math.cos(angle),
        p.y - r * Math.sin(angle),
      );
      if (d < best) {
        best = d;
        id = i;
      }
    });
    if (!indices.includes(id)) indices.push(id);
  }
  let selected = indices[0],
    timer = 0;
  const slider = $("fitPass"),
    button = $("fitPlay");
  const tint = (signal) => "hsl(" + (190 - 2.2 * signal) + " 64% 69%)";
  function draw() {
    const k = +slider.value,
      fit = fits[k],
      a = cloud.getContext("2d"),
      b = flow.getContext("2d"),
      c = mask.getContext("2d");
    for (const ctx of [a, b, c]) ctx.clearRect(0, 0, 540, 440);
    for (const p of cells) point(a, ...xy(p.x, p.y, 498), 5.8, tint(p.h));
    const p = cells[selected],
      center = xy(p.x, p.y, 498);
    point(a, ...center, 15, amber);
    point(a, ...center, 10, "#000");
    point(a, ...center, 6, amber);
    const delta = fit.vectors;
    b.globalAlpha = 0.09;
    b.drawImage(silhouette, 24, -26, 492, 492);
    b.globalAlpha = 1;
    b.strokeStyle = "#8aabb9";
    b.lineWidth = 2.5;
    b.beginPath();
    for (let i = 0; i <= 360; i++) {
      const angle = (i * Math.PI) / 180;
      b.lineTo(
        ...xy(
          Math.cos(angle),
          Math.sin(angle),
          (246 * 0.62 * (1 + 0.33 * Math.cos(5 * angle))) /
            Math.sqrt(1 + 0.5 * 0.33 ** 2),
        ),
      );
    }
    b.closePath();
    b.stroke();
    for (const i of indices) {
      if (i === selected) continue;
      const q = cells[i],
        o = xy(q.x, q.y, 246);
      point(b, ...o, 4, tint(q.h));
      arrow(b, o, delta[i], tint(q.h), 2.3);
    }
    const origin = xy(p.x, p.y, 246);
    point(b, ...origin, 8, amber);
    arrow(b, origin, delta[selected], amber, 4.5);
    c.drawImage(fit.surface, 24, -26, 492, 492);
    $("fitScore").textContent = (100 * fit.score).toFixed(1) + "% IoU";
    $("fitRound").textContent = k ? "Revision " + k + " / 5" : "Initial fit";
    button.textContent = timer ? "Pause" : k === 5 ? "Replay" : "Play";
  }
  function choose(e) {
    const rect = cloud.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * 540) / rect.width,
      y = ((e.clientY - rect.top) * 440) / rect.height;
    let d = 32;
    cells.forEach((p, i) => {
      const [u, v] = xy(p.x, p.y, 498),
        r = Math.hypot(u - x, v - y);
      if (r < d) {
        d = r;
        selected = i;
      }
    });
    draw();
  }
  cloud.onpointerdown = choose;
  cloud.tabIndex = 0;
  cloud.onkeydown = (e) => {
    if (!["ArrowRight", "ArrowLeft"].includes(e.key)) return;
    e.preventDefault();
    selected = (selected + (e.key === "ArrowRight" ? 1 : -1) + n) % n;
    draw();
  };
  function stop() {
    clearInterval(timer);
    timer = 0;
    draw();
  }
  slider.disabled = button.disabled = false;
  slider.oninput = stop;
  button.onclick = () => {
    if (timer) return stop();
    if (+slider.value === 5) slider.value = 0;
    timer = setInterval(() => {
      slider.value = +slider.value + 1;
      if (+slider.value === 5) stop();
      else draw();
    }, 950);
    draw();
  };
  draw();
}
