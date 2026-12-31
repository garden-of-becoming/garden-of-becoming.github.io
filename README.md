# Garden of Becoming

[Visit the garden](https://garden-of-becoming.github.io/) · [Open the observatory](https://garden-of-becoming.github.io/#observatory)

Where simple rules grow into complex worlds.

This repository hosts the public website of Garden of Becoming. The page renders three interactive studies on a Canvas in your browser. The simulation code has no runtime dependencies, analytics, or remote data feeds.

## Programmatic Morphogenesis · V5

[Open the research page](https://garden-of-becoming.github.io/morphogenesis/) to follow a founder cell, view short movement trails, replay a division, or inspect the lineage tree. Use a brush or lasso to remove cells or bleach their pigment. Click any of the [three comparison figures](https://garden-of-becoming.github.io/morphogenesis/#findings) to replay that intervention.

The homepage butterfly uses the same V5 simulation in a worker. It begins in view, pauses off screen and replays cached particle trajectories. The first divisions have shared timing with the interactive experiment. With reduced motion enabled, select Play to start the preview.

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

Run `npm test` with Node.js 20 or newer. The checks grow all 62 specimens, then exercise excision, rewinding, branching, parent links, and CSV counts on the lizard, butterfly, and fish. To check only the lizard, run `node tests/lineage.mjs 0`.
