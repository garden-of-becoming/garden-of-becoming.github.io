// Rasterize cell positions with a Gaussian footprint in simulation units.
// Mix the full RGB triplet by density, not by draw order. Work in a bounded
// pixel buffer and reuse it across animation frames.
const surfaces = new WeakMap();

export function paintTissue(
  ctx,
  frame,
  previous,
  phase,
  cx,
  cy,
  scale,
  sample,
) {
  const { canvas } = ctx;
  const ratio = ctx.getTransform().a;
  const factor = Math.min(1, 1440 / canvas.width, 1152 / canvas.height);
  const width = Math.round(canvas.width * factor);
  const height = Math.round(canvas.height * factor);
  if (!width || !height) return;
  let layer = surfaces.get(canvas);
  if (
    !layer ||
    layer.canvas.width !== width ||
    layer.canvas.height !== height
  ) {
    const off = document.createElement("canvas");
    off.width = width;
    off.height = height;
    const pixels = off.getContext("2d");
    layer = {
      canvas: off,
      pixels,
      image: pixels.createImageData(width, height),
      sums: new Float32Array(width * height * 4),
      xWeight: new Float32Array(width),
    };
    surfaces.set(canvas, layer);
  }
  const { image, sums, xWeight } = layer;
  sums.fill(0);
  image.data.fill(0);
  const dx = (ratio * width) / canvas.width,
    dy = (ratio * height) / canvas.height;
  // Narrower footprints keep the founder and the first daughters distinct.
  const blend = Math.min(1, Math.max(0, (frame.t - 24) / 128));
  const sigma = Math.max(
    0.82,
    (0.0032 + 0.0108 * blend) * scale * Math.min(dx, dy),
  );
  const radius = 3 * sigma,
    inv = -0.5 / (sigma * sigma);
  const data = frame.values;
  let left = width,
    right = -1,
    top = height,
    bottom = -1;
  for (let i = 0; i < frame.n; i++) {
    const j = i * 6;
    let x = data[j],
      y = data[j + 1];
    if (previous && phase < 1) {
      const k = frame.origin[i] * 6;
      x += (previous.values[k] - x) * (1 - phase);
      y += (previous.values[k + 1] - y) * (1 - phase);
    }
    x = (cx + x * scale) * dx - 0.5;
    y = (cy - y * scale) * dy - 0.5;
    const x0 = Math.max(0, Math.ceil(x - radius)),
      x1 = Math.min(width - 1, Math.floor(x + radius));
    const y0 = Math.max(0, Math.ceil(y - radius)),
      y1 = Math.min(height - 1, Math.floor(y + radius));
    if (x0 > x1 || y0 > y1) continue;
    left = Math.min(left, x0);
    right = Math.max(right, x1);
    top = Math.min(top, y0);
    bottom = Math.max(bottom, y1);
    const rgb = sample ? sample(i) : data[j + 5],
      r = rgb >> 16,
      g = (rgb >> 8) & 255,
      b = rgb & 255;
    for (let col = x0; col <= x1; col++)
      xWeight[col] = Math.exp((col - x) * (col - x) * inv);
    for (let row = y0; row <= y1; row++) {
      const v = Math.exp((row - y) * (row - y) * inv);
      let k = (row * width + x0) * 4;
      for (let col = x0; col <= x1; col++, k += 4) {
        const w = v * xWeight[col];
        sums[k] += w * r;
        sums[k + 1] += w * g;
        sums[k + 2] += w * b;
        sums[k + 3] += w;
      }
    }
  }
  const out = image.data,
    opacity = 255 * (1.9 - 0.95 * blend);
  for (let y = top; y <= bottom; y++) {
    let k = (y * width + left) * 4;
    for (let x = left; x <= right; x++, k += 4) {
      const density = sums[k + 3];
      if (density < 0.001) continue;
      out[k] = sums[k] / density;
      out[k + 1] = sums[k + 1] / density;
      out[k + 2] = sums[k + 2] / density;
      out[k + 3] = density * opacity;
    }
  }
  layer.pixels.putImageData(image, 0, 0);
  ctx.save();
  ctx.resetTransform();
  ctx.drawImage(layer.canvas, 0, 0, canvas.width, canvas.height);
  ctx.restore();
}
