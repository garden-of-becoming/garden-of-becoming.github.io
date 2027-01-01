// A bookmarked 3D view used to be the entire page. An explicit anchor wins.
const volume = document.querySelector("#volume");
const query = new URLSearchParams(location.search);
if (!location.hash && (query.has("scene") || query.has("color"))) {
  history.replaceState(null, "", location.search + "#volume");
  volume.scrollIntoView({ block: "start", behavior: "instant" });
}

// The two simulations share one page. Defer 3D workers, WASM and scene data
// until a reader approaches the experiment or a linked color demonstration.
const lazy = new IntersectionObserver(
  (entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    lazy.disconnect();
    import("./volume/lab.js?v=14").catch((error) => {
      console.error(error);
      document.querySelector("#wait").textContent =
        "Could not load the 3D viewer. Reload to try again.";
    });
  },
  { rootMargin: "100px 0px" },
);
lazy.observe(document.querySelector("#lab3d"));
lazy.observe(document.querySelector("#color-study"));
