import { founderHold, stepTime } from "./morphogenesis/pace.js";
import { drawPreview } from "./morphogenesis/render.js?v=6";

const canvas = document.getElementById("butterfly");
const button = document.getElementById("butterfly-toggle");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const frames = [];
const end = 240;
let worker,
  requested = -1,
  visible = false,
  paused = reduced.matches;
let looped = false;
let raf = 0,
  previous = 0,
  step = 0,
  elapsed = 0;

function fallback() {
  worker?.terminate();
  worker = null;
  button.hidden = true;
  canvas.parentElement.classList.remove("ready");
  canvas.hidden = true;
  frames.length = 0;
  cancelAnimationFrame(raf);
}

function buffer() {
  if (requested >= end || requested - step >= 8) return;
  if (!worker) {
    try {
      worker = new Worker(
        new URL("./morphogenesis/preview-worker.js", import.meta.url),
        { type: "module" },
      );
    } catch {
      fallback();
      return;
    }
    worker.onerror = fallback;
    worker.onmessage = ({ data }) => {
      if (!data) return fallback();
      frames[data.t] = data;
      if (data.t === 0 && !paused) {
        drawPreview(canvas, data);
        canvas.parentElement.classList.add("ready");
      }
      if (data.t === end) {
        worker.terminate();
        worker = null;
      }
      schedule();
    };
  }
  requested = Math.min(end, step + 20);
  worker.postMessage(requested);
}

function duration(i) {
  if (i === 0) return founderHold;
  if (i < 20) return stepTime(i);
  return i < 65 ? 30 : i < 130 ? 21 : 17;
}

function tick(now) {
  raf = 0;
  if (paused || !visible || document.hidden || !frames[0]) return;
  elapsed += previous ? Math.min(now - previous, 80) : 0;
  previous = now;
  while (step < end && elapsed >= duration(step)) {
    if (!frames[step + 1]) {
      elapsed = duration(step);
      previous = 0;
      return;
    }
    elapsed -= duration(step);
    step++;
    buffer();
  }
  if (step < end) {
    if (frames[step + 1])
      drawPreview(
        canvas,
        frames[step],
        frames[step + 1],
        elapsed / duration(step),
      );
    else drawPreview(canvas, frames[step]);
  } else {
    if (elapsed < 90) drawPreview(canvas, frames[end]);
    // Let the fully formed wings rest, then fade gently back to the seed.
    if (elapsed > 3650)
      canvas.style.opacity = Math.max(0, (4150 - elapsed) / 500);
    if (elapsed >= 4150) {
      step = 0;
      elapsed = 0;
      looped = true;
    }
  }
  if (step === 0 && looped)
    canvas.style.opacity = Math.min(1, elapsed / founderHold);
  else if (step === 1) canvas.style.opacity = 1;
  canvas.parentElement.classList.add("ready");
  schedule();
}
function schedule() {
  if (!visible || paused || document.hidden || canvas.hidden || raf) return;
  buffer();
  if (frames[0]) raf = requestAnimationFrame(tick);
}
function suspend() {
  previous = 0;
  cancelAnimationFrame(raf);
  raf = 0;
}
function control() {
  button.classList.toggle("stopped", paused);
  button.setAttribute(
    "aria-label",
    (paused ? "Play" : "Pause") + " butterfly growth",
  );
  button.querySelector("use").setAttribute("href", paused ? "#play" : "#pause");
}
button.onclick = () => {
  paused = !paused;
  control();
  if (paused) suspend();
  else schedule();
};
reduced.addEventListener("change", (e) => {
  if (e.matches) {
    paused = true;
    suspend();
    control();
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) suspend();
  else schedule();
});
new IntersectionObserver(
  ([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    button.hidden = false;
    control();
    if (!paused) buffer();
  },
  { rootMargin: "500px" },
).observe(canvas);
new IntersectionObserver(
  ([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= 0.4;
    if (visible) schedule();
    else suspend();
  },
  { threshold: [0, 0.4] },
).observe(canvas);
