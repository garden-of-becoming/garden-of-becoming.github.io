# Garden of Becoming

[Visit the garden](https://garden-of-becoming.github.io/) · [Open the observatory](https://garden-of-becoming.github.io/#observatory)

Where simple rules grow into complex worlds.

This repository hosts the public website of Garden of Becoming. The page renders three interactive studies on a Canvas in your browser. The simulation code has no runtime dependencies, analytics, or remote data feeds.

## Programmatic Morphogenesis

### 2D growth and lineage (V1)

[Grow a colony](https://garden-of-becoming.github.io/morphogenesis/) or [explore its local rules](https://garden-of-becoming.github.io/morphogenesis/#model). Drag a cell and compare contact weights, pressure and signal exchange. The interactive study covers 62 image targets and six analytical outlines. Each target has its own motion coefficients. The latter six use only the autonomous spot rule for color.

The home page and the study start with the same lizard simulation, seed 3100. Growth pauses at step 320 in the study. Cut the tissue to see surviving parents bud into gaps. The lineage CSV distinguishes budding from ordinary division. The site loads V1 parameters on demand from `morphogenesis/v1/data/rules`. The gallery and intervention thumbnails are point samples for display only.

The default view blends the actual 24-bit cell colors with a density-normalized Gaussian kernel. Choose Particles to see individual cells. Trails and Divisions are independent overlays, both off initially. Changing the display leaves the simulation untouched. The old /morphogenesis/v1/ link forwards to this page and preserves section links.

The interactive [fitting figure](https://garden-of-becoming.github.io/morphogenesis/#fitDemo) uses recorded positions and signals at step 100 for the five-lobe shape. The motion arrows show the rule evaluated on that sample. Compare the initial fit with five revisions on one calibration seed at step 352. This is a fit diagnostic, separate from the fresh-seed results.

### 3D growth and repair (V1.2)

Select **3D** next to **2D** or [open the 3D experiment directly](https://garden-of-becoming.github.io/morphogenesis/#volume). A default 2D visit loads no 3D simulation, styles or scenes, even when reading the full article. Returning to an already opened mode keeps its simulation in memory. Each scene loads its own fitted response. Each cell stores a deformable Gaussian. Neighbor overlap produces contact forces. Directional pressure and surface activity change its axes, and ordinary division tends to follow its long axis. All six examples use these dynamics. The browser worker sends one covariance per cell at each saved step. Gaussian splats and the solid Ellipsoids view use the same covariance. Particles shows the centers. Export PLY writes the current Gaussian shapes, including the display width adjustment.

The [Bunny](https://garden-of-becoming.github.io/morphogenesis/?scene=bunny&color=state#volume) uses cell state as a color reporter. The cavity example follows lineage ID #5918 (row 3289 of the mature display population). IDs are assigned at birth, independently of the color reference rows. Each ordinary division closes a parent and adds two daughters. A bud is a new child of a surviving cell. Every birth, death and excision is recorded at its actual step, including events between playback samples. The 3D tree and its CSV show history up to the selected step. For the five NeRF scenes, Original fit uses colors and opacity fitted offline on the new mature cells using 38 views, including views near the starting pose. The fitted appearance does not change the centers or covariance. Buds and developing cells select a record by signal similarity. Mature survivors keep their records. Use the brush to remove cells, then compare the same injury with adaptive states, frozen states or budding disabled.

Compare [Local RGB](https://garden-of-becoming.github.io/morphogenesis/?scene=lego&color=local) with [self-organized spots](https://garden-of-becoming.github.io/morphogenesis/?scene=bunny&color=spots). The first integrates three local signals with momentum and reads a shared per-scene response fitted to color samples and rendered views. [Previous RGB](https://garden-of-becoming.github.io/morphogenesis/?scene=lego&color=previous) preserves the earlier rule for matched comparisons. The spot rule has no spatial pigment target. Pigment exchange toggles between two trajectories from the same founder. Bleach all clears the pigment variables in intact tissue at step 384. Pigments do not feed back into motion or budding. Match opacity keeps the calibrated opacity. Turn it off for a common opacity of 0.91. Both settings use live cell shapes.

## Programmatic Morphogenesis · V5 archive

[Open the V5 archive](https://garden-of-becoming.github.io/morphogenesis/v5/) to follow a founder cell, view short movement trails, replay a division, or inspect the lineage tree. Use a brush or lasso to remove cells or bleach their pigment. Click any of the [three comparison figures](https://garden-of-becoming.github.io/morphogenesis/v5/#findings) to replay that intervention.

The 62 specimens load their V5 rules on demand. Three have benchmark data. The others are exploratory fits. The first run starts once the experiment is visible and pauses at step 240. Reduced-motion mode starts on a single cell and waits for Play.

[Download the model](https://garden-of-becoming.github.io/morphogenesis/model.zip) or read the [build instructions](morphogenesis/model/README.md). Run `python3 tests/package-model.py` after changing the source, parameters or compiled module to refresh the archive.

Run `node tests/build-figures.mjs` after changes to the simulation or its inputs to update migration, bleaching and repair snapshots. The [four candidate comparisons](morphogenesis/data/finalists.json) use historical V5 validation data for lizard seed 15603. Shape, color and division counts are evaluated at step 512. Wound IoU compares the excised and intact runs. Travel measures 24-step displacement over early growth, excluding divisions and mean translation. Fractional scores are plotted on a 0–1 scale. Other bars use each metric’s maximum among the four candidates.

## Explore the systems

- [De Jong attractor](https://paulbourke.org/fractals/peterdejong/) — The orbit of a two-dimensional map accumulates into a density image. Move the pointer over the canvas to perturb the coefficients. Sliders add offsets to the slowly varying map.
- [Gray–Scott reaction–diffusion](https://www.karlsims.com/rd.html) — Two interacting concentrations evolve by diffusion and reaction on a circular domain. Draw to introduce material or change the feed and removal rates.
- [Collective motion](https://red3d.com/cwr/boids/) — Agents combine local separation, alignment, and cohesion with a soft boundary. Move through the flock to scatter it.

These are interactive illustrations of mathematical models. Their purpose is exploration. The descriptions above link to background reading for each system.

## Run locally

Serve this directory with a static file server, for example `python3 -m http.server 8000 --bind 127.0.0.1`, then open [localhost](http://127.0.0.1:8000/). No build step is needed. GitHub Pages publishes the root of the main branch.

The simulations are in [systems.js](systems.js). [garden.js](garden.js) manages the controls, rendering loop and motion preferences. The illustrations pause when they leave the viewport. Visitors who prefer reduced motion start with a still image and can opt into playback.

## Type

The site includes the Latin web fonts Cormorant Garamond and Manrope from Google Fonts under the SIL Open Font License. See the [Cormorant](assets/fonts/cormorantgaramond-OFL.txt) and [Manrope](assets/fonts/manrope-OFL.txt) license files.

## Checking the genealogy

Run `npm test` with Node.js 20 or newer to check the unified page, 2D rendering and the 3D pigment controls. The archive checks grow all 62 specimens, then exercise excision, rewinding, branching, parent links, and CSV counts on the lizard, butterfly, and fish. To check only the lizard, run `node tests/lineage.mjs 0`.
