# Programmatic Morphogenesis · V5

[Run the study](https://garden-of-becoming.github.io/morphogenesis/) · [Download the model](https://garden-of-becoming.github.io/morphogenesis/model.zip)

The archive includes the particle simulator, all 62 fitted rules, the browser adapter, the lineage recorder, a Python fitter and two experiment tables. The [viewer](https://github.com/garden-of-becoming/garden-of-becoming.github.io/tree/main/morphogenesis) uses those same files. The lizard, butterfly and tropical fish are the three benchmark specimens. The remaining 59 are exploratory fits.

## Run from the archive

In the extracted morphogenesis/model directory, use Node.js 20 or later.

```sh
node run.mjs lizard 240 > lizard.csv
node run.mjs butterfly 240 > butterfly.csv
```

The shipped module uses seed 14000. The lizard has 1,107 living cells at step 48 and 1,949 at step 240. The CSV includes parents that have divided and cells that have died. Each division ends one identity and starts two others. See ../data/specimens.json for specimen IDs.

## What runs

- [transport.cpp](transport.cpp) contains the V5 response, pigment, motion and division rules. Read Tissue::tick in order. The normal simulation uses no external quotas. The optional quota branch is for the matched-count diagnostic.
- [live.cpp](live.cpp) provides particle state, neighbor search, short-range forces and directional signal exchange. V5 reuses Model::observe and Model::react in mode 3. The other update paths in that file are legacy controls. The V5 browser never calls Model::step.
- [pages/runtime.cpp](pages/runtime.cpp) runs the selected intervention, records predecessor slots and saves checkpoints for rewinding. The simulator has no access to the lineage IDs. Colony in ../colony.js joins successive steps using the exact predecessor indices.
- ../data/settings.bin holds 24 float32 values for contact physics and signaling followed by 26 for behavior. Each file in ../data/rules has 12 header values and 2,400 rows of 12 values. A row stores a signal-space center, two sets of three shape and transport coefficients, and three pigment coefficients. All values use little-endian float32.
- Every successful division adds a short-lived pulse. Local exchange propagates the pulse and changes the speed of polarized migration. Movement changes which contacts can divide. The fitted rule sends color signals to neighbors. Daughters inherit pigment, polarity, pulse and internal signals. Display colors come from the three pigment concentrations.

## Rebuild

With uv installed, run `sh build.sh wasm`. Zig 0.14.1 builds tissue.wasm in this directory. The Node runner uses this local build when present. Remove that generated file or run from a fresh copy to use the packaged module.

The optional fitter uses Python 3.11+, NumPy, SciPy, Pillow and a C++17 compiler on macOS or Linux. Provide a transparent PNG with appreciable foreground near its center. The benchmark inputs are from the [NPA target collection](https://github.com/SelfOrg-NPA/SelfOrg-NPA.github.io/tree/79a8113e0f2d8df84ec57063ce9c0cf3b7791c99/growing_demo/target_images).

```sh
sh build.sh native
python3 -m venv .venv
. .venv/bin/activate
python -m pip install numpy scipy pillow
python fit.py --output fitted lizard.png
node run.mjs lizard 240 fitted/lizard.bin > fitted.csv
```

The fitter samples six neutral colonies at step 104. At two spatial scales, it fits local signal responses to the foreground mass and its spatial derivatives. It fits the pigment emission coefficients through a neighborhood averaging operator. Training uses position and color supervision. During growth, cells receive neither an image nor absolute coordinates. The fitter holds the shared behavioral coefficients fixed. For a mask with an empty center, try the optional --rooted flag. Outcomes vary by target. Some fits stagnate, fragment or exceed the population limit.

## Reading the results

The images use one browser simulation. The values in ../data/results.csv come from separate native trials using seeds 13010–13019 for lizard and 13010–13014 for butterfly and tropical fish. Shape IoU compares centered silhouettes. The columns iou240, freeze_240 and halt_240 correspond to full growth, no active motion after step 48, and no division after step 48. The passive control disables active motion from the start. Short-range forces persist. Wound IoU compares the cut region at step 512 to the same region in an intact run, in a frame fixed at the step-320 injury.

The separate ../data/matched.csv experiment reassigns births and deaths under externally fixed counts. It uses the no-motion run as the budget. One lizard trial could not fit all births. It is excluded from paired means. These diagnostics do not influence the live growth rule. Floating point differences can change trajectories across builds.

Program search was inspired by [Jiayi Weng’s Beating Neural Nets with Code](https://trinkle23897.github.io/beating-neural-nets/). We chose candidate structures, evaluated shape, movement, color, cell production and repair, then revised the candidates. This release covers simulation and fitting with the selected parameters.
