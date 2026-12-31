# Garden of Becoming

[Visit the garden](https://garden-of-becoming.github.io/) · [Open the observatory](https://garden-of-becoming.github.io/#observatory)

Where simple rules grow into complex worlds.

This repository hosts the public website of Garden of Becoming. The page renders three interactive studies on a Canvas in your browser. The simulation code has no runtime dependencies, analytics, or remote data feeds.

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
