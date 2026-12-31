"use strict";
const el = (id) => document.getElementById(id);
const { Attractor, Reaction, Flock, sky } = Garden;
const studies = [
  {
    name: "De Jong attractor",
    source: "https://paulbourke.org/fractals/peterdejong/",
    model: Attractor,
    guide: "Move over the field or drag to bend the folds.",
    text: "Each point becomes the input for the next pair of sine and cosine calculations. After many iterations, the orbit traces a delicate structure. The controls shift two coefficients as they slowly drift.",
    sliders: [
      ["Offset to a", -0.15, 0.15, 0.005, 0],
      ["Offset to c", -0.15, 0.15, 0.005, 0],
    ],
  },
  {
    name: "Reaction–diffusion",
    source: "https://www.karlsims.com/rd.html",
    model: Reaction,
    guide: "Draw inside the circle to add the second chemical.",
    text: "In the Gray–Scott model, two substances react and spread at different rates. One is replenished as the other decays. Adjust their rates to change the balance between spots, stripes, and patches.",
    sliders: [
      ["Feed rate", 0.02, 0.055, 0.001, 0.035],
      ["Removal rate", 0.05, 0.069, 0.001, 0.061],
    ],
  },
  {
    name: "Collective motion",
    source: "https://red3d.com/cwr/boids/",
    model: Flock,
    guide: "Move or drag to scatter the flock.",
    text: "Each agent moves away from crowded neighbors, matches nearby headings, and turns toward its local group. A soft circular boundary contains the flock. How little alignment can sustain a shared direction?",
    sliders: [
      ["Alignment", 0, 1.8, 0.01, 0.72],
      ["Cohesion", 0, 1.2, 0.01, 0.54],
    ],
  },
];
const reduce = matchMedia("(prefers-reduced-motion: reduce)");

const field = el("field"),
  lab = el("lab"),
  sample = el("sample");
let hero,
  focus,
  index = 0,
  paused = reduce.matches,
  labPaused = false,
  visible = true,
  frameID = 0,
  previous = -1;
function make(c, k, small = false) {
  const n = small
    ? 320
    : Math.floor(
        Math.min(
          1260,
          Math.max(520, c.clientWidth * Math.min(1.5, devicePixelRatio || 1)),
        ),
      );
  c.width = c.height = n;
  return new studies[k].model(c.getContext("2d"), n, small);
}
function control(button, stopped) {
  const name = stopped ? "Play" : "Pause";
  button.setAttribute("aria-label", name + " simulation");
  button
    .querySelector("use")
    .setAttribute("href", stopped ? "#play" : "#pause");
  if (button.querySelector("span"))
    button.querySelector("span").textContent = name;
}
function number(i) {
  return "Fig. 0" + (i + 1);
}
function select(i) {
  index = (i + studies.length) % studies.length;
  const info = studies[index];
  el("figureNo").textContent = number(index);
  el("figureName").textContent = info.name;
  el("heroDetail").setAttribute("aria-label", "Explore " + info.name);
  field.setAttribute("aria-label", info.name + ". " + info.guide);
  hero = make(field, index);
  previous = -1;
  start();
}
function current() {
  return lab.open ? focus : hero;
}
function isActive() {
  return (
    current() &&
    !document.hidden &&
    (lab.open ? !labPaused : visible && !paused)
  );
}
function start() {
  if (isActive() && !frameID) frameID = requestAnimationFrame(frame);
}
function frame(t) {
  frameID = 0;
  if (!isActive()) {
    previous = -1;
    return;
  }
  if (previous < 0) previous = t;
  if (t - previous >= 1000 / 30 - 1) {
    const dt = Math.min(0.075, (t - previous) / 1000);
    current().frame(dt);
    previous = t;
  }
  start();
}
function interact(c, get) {
  let pointerDown = false;
  function update(e) {
    if ((e.pointerType === "touch" || !isActive()) && !pointerDown) return;
    const rect = c.getBoundingClientRect();
    const p = {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    };
    const target = get();
    if (!target) return;
    target.touch(p);
    if (!isActive() && (pointerDown || e.type === "pointerdown"))
      target.frame(0.033);
  }
  c.addEventListener("pointermove", update);
  c.addEventListener("pointerdown", (e) => {
    pointerDown = true;
    c.setPointerCapture(e.pointerId);
    update(e);
  });
  const clear = () => {
    pointerDown = false;
    get()?.touch(null);
  };
  c.addEventListener("pointerleave", clear);
  c.addEventListener("pointercancel", clear);
  c.addEventListener("pointerup", (e) => {
    pointerDown = false;
    if (e.pointerType !== "mouse") clear();
  });
}
function pauseHero() {
  paused = !paused;
  previous = -1;
  control(el("pauseHero"), paused);
  start();
}
function openLab(k) {
  const info = studies[k];
  el("labName").textContent = info.name;
  el("labId").textContent = "Observatory   /   " + number(k);
  el("theory").textContent = info.text;
  el("source").href = info.source;
  el("instruction").textContent = info.guide;
  sample.setAttribute("aria-label", info.name + " simulation");
  const wrap = el("settings");
  wrap.replaceChildren();
  for (const [i, [name, min, max, step, value]] of info.sliders.entries()) {
    const label = document.createElement("label"),
      out = document.createElement("output"),
      input = document.createElement("input");
    Object.assign(input, {
      id: "slider" + i,
      type: "range",
      min,
      max,
      step,
      value,
    });
    input.setAttribute("aria-label", name);
    out.setAttribute("for", input.id);
    out.value = value.toFixed(step < 0.01 ? 3 : 2);
    input.addEventListener("input", () => {
      out.value = Number(input.value).toFixed(step < 0.01 ? 3 : 2);
      focus.set(i, Number(input.value));
      if (labPaused && k !== 0) focus.frame(0.033);
    });
    label.append(name, out, input);
    wrap.append(label);
  }
  el("reset").onclick = () => {
    info.sliders.forEach((s, j) => {
      const input = el("slider" + j);
      input.value = s[4];
      input.parentElement.querySelector("output").value = s[4].toFixed(
        s[3] < 0.01 ? 3 : 2,
      );
    });
    focus.reset();
  };
  labPaused = reduce.matches;
  control(el("run"), labPaused);
  lab.showModal();
  lab.scrollTop = 0;
  focus = make(sample, k);
  previous = -1;
  start();
}
el("run").onclick = () => {
  labPaused = !labPaused;
  control(el("run"), labPaused);
  previous = -1;
  start();
};
el("close").onclick = () => lab.close();
lab.addEventListener("click", (e) => {
  if (e.target === lab) lab.close();
});
lab.addEventListener("close", () => {
  focus = null;
  previous = -1;
  start();
});
el("heroDetail").onclick = () => openLab(index);
el("prev").onclick = () => select(index - 1);
el("next").onclick = () => select(index + 1);
el("pauseHero").onclick = pauseHero;
const cards = [...document.querySelectorAll(".study")];
const lazy = new IntersectionObserver(
  (entries) => {
    for (const entry of entries)
      if (entry.isIntersecting) {
        const card = entry.target;
        lazy.unobserve(card);
        make(card.querySelector("canvas"), +card.dataset.study, true);
      }
  },
  { rootMargin: "500px" },
);
cards.forEach((card) => {
  card.onclick = () => openLab(+card.dataset.study);
  lazy.observe(card);
});
const menu = el("menu"),
  nav = el("nav");
const researchToggle = el("research-toggle"),
  researchLinks = el("research-links");
function showResearch(open) {
  researchLinks.hidden = !open;
  researchToggle.setAttribute("aria-expanded", String(open));
}
researchToggle.onclick = () => showResearch(researchLinks.hidden);
researchToggle.parentElement.addEventListener("focusout", (event) => {
  if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
    showResearch(false);
});
function toggle(on) {
  if (!on) showResearch(false);
  menu.setAttribute("aria-expanded", String(on));
  menu.setAttribute("aria-label", on ? "Close navigation" : "Open navigation");
  nav.classList.toggle("open", on);
}
menu.onclick = () => toggle(!nav.classList.contains("open"));
nav.addEventListener("click", (event) => {
  if (event.target.closest("a")) toggle(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !researchLinks.hidden) {
    showResearch(false);
    researchToggle.focus();
  } else if (e.key === "Escape" && nav.classList.contains("open")) {
    toggle(false);
    menu.focus();
  }
});
document.addEventListener("click", (e) => {
  if (!e.target.closest(".research-menu")) showResearch(false);
  if (!e.target.closest("header")) toggle(false);
});
new IntersectionObserver(([e]) => {
  visible = e.isIntersecting;
  start();
}).observe(field);
document.addEventListener("visibilitychange", () => {
  previous = -1;
  start();
});
reduce.addEventListener("change", (e) => {
  if (e.matches) {
    paused = true;
    labPaused = true;
    control(el("pauseHero"), true);
    control(el("run"), true);
  }
});
interact(field, () => hero);
interact(sample, () => focus);
sky();
control(el("pauseHero"), paused);
select(0);
let pending;
window.addEventListener("resize", () => {
  clearTimeout(pending);
  pending = setTimeout(sky, 170);
});
