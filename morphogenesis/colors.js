// Display only. The three local signals are projected through a fixed linear
// probe. Its output indexes a palette sampled from the reference foreground.
// The simulator never receives the probe, reference colors or lineage IDs.
export function readPalettes(buffer, count) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let offset = 0;
  function number() {
    const value = view.getFloat32(offset, true);
    offset += 4;
    return value;
  }
  const [ax, ay, bx, by, cx, cy] = Array.from({ length: 6 }, number);
  const palettes = Array.from({ length: count }, () => {
    const x0 = number(),
      y0 = number();
    const colors = Array.from({ length: 128 }, () => {
      const rgb = bytes.subarray(offset, offset + 3);
      offset += 3;
      return "rgb(" + rgb.join(",") + ")";
    });
    const preview = Array.from(
      bytes.subarray(offset, offset + 800),
      (k) => colors[k],
    );
    offset += 800;
    const field = new Uint8Array(128 * 128);
    for (let i = 0; i < field.length; ) {
      const run = bytes[offset++],
        value = bytes[offset++];
      if (!run || value >= colors.length || i + run > field.length)
        throw Error("Invalid emoji palette");
      field.fill(value, i, i + run);
      i += run;
    }
    const index = (u) => Math.max(0, Math.min(127, Math.floor(64 + 56 * u)));
    function shade(values, i) {
      const j = i * 6 + 2;
      const a = values[j],
        b = values[j + 1],
        c = values[j + 2];
      const x = index(a * ax + b * bx + c * cx - x0);
      const y = index(a * ay + b * by + c * cy - y0);
      return colors[field[y * 128 + x]];
    }
    return { preview, shade };
  });
  if (offset !== bytes.length) throw Error("Unexpected palette count");
  return palettes;
}
