const $ = (id) => document.getElementById(id);
const volume = $("volume");
const features = ["scene", "color", "mix", "optics"];
let startup,
  active = false,
  remembered = new URLSearchParams();
function start3D() {
  if (startup) return startup;
  document.querySelectorAll("[data-src]").forEach((img) => {
    img.src = img.dataset.src;
  });
  if (!document.querySelector("style[data-volume]")) {
    const theme = document.createElement("link");
    theme.rel = "stylesheet";
    theme.href = new URL("./volume/volume.css?v=23", import.meta.url);
    document.head.append(theme);
  }
  startup = import("./volume/lab.js?v=22").catch((error) => {
    console.error(error);
    $("wait").textContent =
      "Could not load the 3D viewer. Reload to try again.";
  });
  return startup;
}
function dimension(three) {
  active = three;
  $("show2d").setAttribute("aria-pressed", String(!three));
  $("show3d").setAttribute("aria-pressed", String(three));
  $("picker2d").hidden = $("experiment").hidden = three;
  volume.hidden = $("color-study").hidden = !three;
  document.querySelector(".skip").href = three ? "#volume" : "#experiment";
  if (three) {
    document.querySelector(".skip").href = location.search + "#volume";
    if (!startup) {
      for (const b of volume.querySelectorAll("button, input, select"))
        b.disabled = true;
    }
    start3D();
  }
  document.dispatchEvent(new Event("dimensionchange"));
}
function switchTo(three) {
  if (active !== three) {
    const url = new URL(location.href);
    if (!three) remembered = new URLSearchParams(url.search);
    for (const name of features) {
      if (three && remembered.has(name))
        url.searchParams.set(name, remembered.get(name));
      else url.searchParams.delete(name);
    }
    if (three && !url.searchParams.has("scene"))
      url.searchParams.set("scene", "lego");
    url.hash = three ? "volume" : "";
    history.pushState(null, "", url);
    dimension(three);
    if (three) startup.then((module) => module?.linkToView());
  }
  window.scrollTo({ top: 0, behavior: "instant" });
}
function restore() {
  const query = new URLSearchParams(location.search);
  const three =
    location.hash === "#volume" ||
    location.hash === "#color-study" ||
    (location.hash !== "#experiment" &&
      (query.has("scene") || query.has("color")));
  dimension(three);
}
$("show2d").onclick = () => switchTo(false);
$("show3d").onclick = () => switchTo(true);
window.addEventListener("popstate", restore);
restore();

const fit = $("fitDemo");
const loadFit = new IntersectionObserver(
  (entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    loadFit.disconnect();
    import("./v1/fitting.js?v=1")
      .then((module) => module.startFitting())
      .catch((error) => {
        console.error(error);
        $("fitRound").textContent = "Reload to try again";
      });
  },
  { rootMargin: "400px" },
);
loadFit.observe(fit);
