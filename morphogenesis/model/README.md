# Programmatic Morphogenesis

This is the source of the [interactive particle study](https://garden-of-becoming.github.io/morphogenesis/). The model uses the same local rule before and after injuries. The application records ancestry and colors separately. The downloaded archive includes a headless example, all 62 response tables, and the compiled WebAssembly module. The browser UI lives in the [website repository](https://github.com/garden-of-becoming/garden-of-becoming.github.io/tree/main/morphogenesis).

## Run an example

From the model directory of the unpacked archive, use Node.js 20 or newer.

```sh
node run.mjs lizard 160 > lineage.csv
node run.mjs butterfly 160 > butterfly.csv
```

The default seed is 11000. The shipped module produces 1,901 living lizard cells at step 160. The CSV includes the founder, divisions and natural deaths. Use the IDs listed in ../data/specimens.json. Cells live on the half-open interval from birth to end. When two outputs share one parent slot, the parent node ends and two nodes start.

## Build the simulation

Run `sh build.sh wasm` with uv installed. This uses Zig 0.14.1 to compile pages/runtime.cpp, which includes live.cpp. The runner prefers the local build if present. The copy in ../data is the deployed build.

- **live.cpp** contains the continuous-space model. Read Model::step for the update order, observe for pairwise interactions, react for signal exchange, and response for the fitted score. The demo uses mode 3, mask 0, and a negative term count of −384. Other paths allow experimental controls. The separate trial function at the end is a native experiment driver.
- **pages/runtime.cpp** keeps checkpoints and records the actual origin slots. It replays from a checkpoint for a cut. Step indices and lineage IDs stay outside the cell rule.
- **../data/response.bin** contains little-endian float32 values. First come 15 settings in Settings order and a 3 × 3 contact matrix. Then come 384 sets of three center coordinates and an inverse squared width, followed by 384 coefficients per specimen. The bias is zero. See ../colony.js for unpacking.

## Fit a silhouette

The optional native fitter uses Python 3.11+, NumPy, SciPy, Pillow and a C++17 compiler. Run these commands in this directory on macOS or Linux. Provide a transparent PNG with a connected foreground near its center. The example uses the [lizard target from the NPA demonstration](https://github.com/SelfOrg-NPA/SelfOrg-NPA.github.io/tree/79a8113e0f2d8df84ec57063ce9c0cf3b7791c99/growing_demo/target_images).

```sh
sh build.sh native
python3 -m venv .venv
. .venv/bin/activate
python -m pip install numpy scipy pillow
python fit.py lizard.png fitted.f32
node run.mjs lizard 160 fitted.f32 > fitted.csv
```

The optional third argument replaces that specimen’s response for one run. The fitter samples the alpha mask, runs three neutral colonies, selects 384 centers in signal space, and solves a regularized linear system. It uses the shared signal law. No color information enters the fit. Some shapes go extinct or exceed the population limit. The browser gallery uses a shifted fitting origin for bug and cherries, which the single-image example leaves centered. Compiler, math library and floating-point differences may change trajectories.

## Model selection

selection.csv holds the 24 lizard validation results. Candidate numbers are the indices in fit.py’s setup function. Each setting uses three fitting seeds (100–102), two validation seeds (202–203) and one of three division thresholds. The lower threshold is 0.24 below the division threshold. We ranked by mean silhouette IoU across steps 180 and 240. Candidate 1 with threshold 0.61 won. The study’s lizard results use 20 other seeds (11000–11019).

The design process builds on [Jiayi Weng, *Beating Neural Nets with Code*](https://trinkle23897.github.io/beating-neural-nets/). Here, experiments guide edits to the rule, and regression fits the target-specific coefficients.
