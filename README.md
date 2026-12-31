# Garden of Becoming

[Visit the garden](https://garden-of-becoming.github.io/) · [Open the observatory](https://garden-of-becoming.github.io/#observatory)

Where simple rules grow into complex worlds.

This repository hosts the public website of Garden of Becoming. The page renders three interactive studies on a Canvas in your browser. The simulation code has no runtime dependencies, analytics, or remote data feeds.

## Programmatic Morphogenesis

[Open the research page](https://garden-of-becoming.github.io/morphogenesis/). Choose among 62 fitted specimens, replay growth from a single cell, mark an injury with a brush or lasso, or follow the descendants of a cell. Tree records are generated from each particle's actual fate during simulation. A CSV export includes divisions, natural deaths and excisions up to the selected step.

The [model guide](https://garden-of-becoming.github.io/morphogenesis/#model) explains the role of local signals and shape-specific parameters. The [measurements](https://garden-of-becoming.github.io/morphogenesis/#findings) refer to the continuous-contact lizard experiments. Browser simulations use WebAssembly and load the compiled runtime, fitted responses and preview data from this site. No interaction data is uploaded.

The [model download](https://garden-of-becoming.github.io/morphogenesis/model.zip) includes the C++ model, browser adapter, compiled module, coefficients, lineage recorder, optional Python fitter and the validation sweep. See the [model guide and commands](morphogenesis/model/README.md). Run `python3 tests/package-model.py` after changes to those files to update the archive.

Opening the experiment or choosing a new specimen starts a single cell. Growth waits until at least half the tissue view is visible and pauses at step 160. Visitors who prefer reduced motion can start it with Play.

The Emoji view uses a display-only lookup from signals to reference colors. Pigment shows the simulated activator pattern. Motion magnifies recent same-ID trajectories by 100×. Division replays interpolate the actual pair of recorded states. No extra simulation steps are added.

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
