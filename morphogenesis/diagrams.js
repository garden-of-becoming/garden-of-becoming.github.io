import { readGallery, thumbnail } from "./figures.js";

const $ = (id) => document.getElementById(id);
const percent = (value) => (100 * value).toFixed(1) + "%";
async function data(path, type = "json") {
  const response = await fetch(new URL("./data/" + path, import.meta.url));
  if (!response.ok) throw Error(path);
  return response[type]();
}
function choices(container, initial, callback) {
  const buttons = [...container.querySelectorAll("button")];
  function select(i) {
    buttons.forEach((btn, k) =>
      btn.setAttribute("aria-pressed", String(k === i)),
    );
    callback(i);
  }
  buttons.forEach((btn, k) => (btn.onclick = () => select(k)));
  select(initial);
}
function bars(box, entries) {
  const nodes = entries.map(([label, value, amount]) => {
    const row = document.createElement("div");
    const title = document.createElement("span"),
      bar = document.createElement("i"),
      number = document.createElement("output");
    title.textContent = label;
    number.textContent = value;
    bar.style.setProperty("--score", 100 * Math.min(amount, 1) + "%");
    row.append(title, bar, number);
    return row;
  });
  box.replaceChildren(...nodes);
}

async function matched() {
  // Average complete four-way sets, dropping the trial with infeasible quotas.
  const [keys, ...lines] = (await data("matched.csv", "text"))
    .trim()
    .split("\n")
    .map((row) => row.trim().split(","));
  const runs = lines.filter(
    (a) =>
      a[1] === "lizard" &&
      a.slice(5).every((n) => n !== "" && Number.isFinite(Number(n))),
  );
  const stages = $("compare-step");
  const labels = [
    "Local division · moving",
    "Local division · passive",
    "Uniform attempts · moving",
    "Uniform attempts · passive",
  ];
  choices(stages, 0, (i) => {
    const t = stages.children[i].textContent;
    const summary = ["full", "passive", "random", "both"].map((key, k) => {
      const col = keys.indexOf(key + t);
      const score =
        runs.reduce((sum, row) => sum + Number(row[col]), 0) / runs.length;
      return [labels[k], percent(score), score];
    });
    bars($("match-bars"), summary);
  });
}
function strip(id, frames, captions) {
  const figs = frames.map((points, i) => {
    const item = document.createElement("div"),
      canvas = document.createElement("canvas"),
      title = document.createElement("span");
    canvas.width = canvas.height = 300;
    canvas.setAttribute("aria-hidden", "true");
    thumbnail(canvas, points);
    title.textContent = captions[i];
    item.append(canvas, title);
    return item;
  });
  $(id).replaceChildren(...figs);
}
async function intervention() {
  const points = readGallery(await data("interventions.bin", "arrayBuffer"));
  strip("repair-strip", points.slice(0, 3), [
    "Intact",
    "Right cut",
    "Step 512",
  ]);
  choices($("messaging"), 0, (i) => {
    strip("bleach-strip", points.slice(3 + 3 * i, 6 + 3 * i), [
      "Bleached",
      "+8 steps",
      "+32 steps",
    ]);
    $("pigment-finding").textContent = i
      ? "With pigment exchange blocked, the wings stay gray."
      : "Neighbor signals restore the wing pattern after bleaching.";
  });
}
async function motion() {
  const canvas = $("motionTrace"),
    ctx = canvas.getContext("2d");
  const frames = (await data("migration.json")).map(
    (rows) =>
      new Map(
        rows.map(([id, x, y, pulse]) => [
          id,
          {
            x: (x - 2700) * 0.175 + 438,
            y: (y - 1370) * 0.175 + 164,
            pulse: pulse / 1000,
          },
        ]),
      ),
  );
  const slider = $("traceTime");
  function draw(k) {
    slider.value = k + 48;
    $("traceStep").textContent = "Step " + (48 + k);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Highlight pulse strength independently of pigment. A disappearing ID
    // breaks the chain, so birth displacements cannot appear in the trails.
    for (const { x, y, pulse } of frames[k].values()) {
      const t = pulse / (1 + pulse);
      const c = [77 + 178 * t, 163 + 28 * t, 201 - 130 * t]
        .map(Math.round)
        .join(",");
      ctx.fillStyle = "rgba(" + c + ",.16)";
      ctx.beginPath();
      ctx.arc(x, y, 18 + 10 * t, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = "rgb(" + c + ")";
      ctx.beginPath();
      ctx.arc(x, y, 16, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = "#07163258";
      ctx.beginPath();
      ctx.arc(x + 1, y + 1, 7, 0, 2 * Math.PI);
      ctx.fill();
    }
    for (const [id, { x, y }] of frames[k]) {
      if (id % 3 !== 0) continue;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let j = k - 1; j >= 0; j--) {
        const q = frames[j].get(id);
        if (!q) break;
        ctx.lineTo(q.x, q.y);
      }
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#071428b5";
      ctx.stroke();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = "#d4f1ff";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, 2 * Math.PI);
      ctx.fillStyle = "#f0f8ff";
      ctx.fill();
    }
  }
  let timer;
  const stop = () => clearInterval(timer);
  function replay() {
    stop();
    let k = 0;
    draw(k);
    timer = setInterval(() => {
      draw(++k);
      if (k === 24) stop();
    }, 90);
  }
  draw(24);
  slider.oninput = () => {
    stop();
    draw(Number(slider.value) - 48);
  };
  $("replayMotion").onclick = replay;
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (
        entry.intersectionRatio >= 0.6 &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        observer.disconnect();
        replay();
      }
    },
    { threshold: 0.6 },
  );
  observer.observe(canvas);
}
async function learning() {
  const [buffer, rows] = await Promise.all([
    data("finalists.bin", "arrayBuffer"),
    data("finalists.json"),
  ]);
  const frames = readGallery(buffer);
  thumbnail($("shapeGoal"), frames[0]);
  const options = $("candidate");
  rows.forEach((r) => {
    const b = document.createElement("button");
    b.textContent = r.rule;
    b.setAttribute("aria-label", "Rule " + r.rule);
    options.append(b);
  });
  choices(
    options,
    rows.findIndex((r) => r.rule === "2.2"),
    (i) => {
      const r = rows[i];
      thumbnail($("candidateShape"), frames[i + 1]);
      $("ruleName").textContent =
        "Rule " + r.rule + (r.rule === "2.2" ? " · selected" : "");
      // All candidates share the same scale for each metric. Fractions are
      // plotted directly. Other quantities are relative to the largest trial.
      const relative = (key) => r[key] / Math.max(...rows.map((a) => a[key]));
      bars($("trial-bars"), [
        ["Shape IoU", percent(r.shape), r.shape],
        ["Wound IoU", percent(r.repair), r.repair],
        ["Color error", r.color.toFixed(3), relative("color")],
        ["24-step travel", r.travel.toFixed(3), relative("travel")],
        ["Divisions", r.births.toLocaleString("en-US"), relative("births")],
      ]);
    },
  );
}
for (const [id, render] of [
  ["matched", matched],
  ["motionTrace", motion],
  ["bleach-strip", intervention],
  ["learning", learning],
]) {
  const el = $(id);
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      render().catch(() => {
        const msg = document.createElement("p");
        msg.textContent = "Diagram unavailable. Reload to try again.";
        el.after(msg);
      });
    },
    { rootMargin: "520px" },
  );
  observer.observe(el);
}
