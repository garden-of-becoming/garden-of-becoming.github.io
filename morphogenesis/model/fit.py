"""Calibrate a V5 law from one or more transparent PNGs. See README.md."""

from pathlib import Path
from functools import lru_cache
import sys

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from scipy.sparse import csr_matrix, diags
from engine import chem, run as neutral


def points(name):
    with Image.open(name) as image:
        alpha = image.convert("RGBA").getchannel("A")
    n = max(alpha.size)
    mask = Image.new("L", (n, n))
    mask.paste(alpha, ((n - alpha.width) // 2, (n - alpha.height) // 2))

    def foreground(size):
        data = mask.resize((size, size), Image.Resampling.LANCZOS)
        return np.asarray(data) > 0.05 * 255

    size = 128
    for _ in range(5):
        count = foreground(size).sum()
        if not count:
            raise ValueError("Empty foreground")
        size = max(1, min(1024, round(size * (4096 / count) ** 0.5)))
    pitch = 2 / size
    return (np.argwhere(foreground(size)[::-1].T) + 0.5) * pitch - 1, pitch


def setup(i):
    law, cycles, radius, spacing = [
        (4, 4, 0.11, 0.023),
        (1, 4, 0.105, 0.023),
        (4, 4, 0.11, 0.019),
        (1, 4, 0.105, 0.019),
        (13, 4, 0.102, 0.019),
        (21, 4, 0.102, 0.019),
        (11, 4, 0.102, 0.019),
        (0, 4, 0.102, 0.019),
    ][i]
    return {
        "mode": 3,
        "law": chem(law),
        "radius": radius,
        "spacing": spacing,
        "cycles": cycles,
        "memory": 0.76,
        "source": 0.034 * radius / 0.132,
        "rate": 0.42,
        "spread": 0.94,
        "threshold": 0.64,
        "lower": 0.40,
        "mortality": 0.12,
    }


@lru_cache
def reference(name):
    with Image.open(name) as img:
        rgba = np.asarray(img.convert("RGBA"))
    y, x = np.where(rgba[..., 3] > 127)
    h, w = rgba.shape[:2]
    xy = np.stack((2 * x + 1 - w, h - 1 - 2 * y), 1) / max(h, w)
    return cKDTree(xy - xy.mean(0)), rgba[y, x, :3].astype(float) / 255


def target(name, xy):
    tree, color = reference(name)
    return color[tree.query(xy, k=3)[1]].mean(axis=1)


def contacts(x, rad):
    n = len(x)
    q = cKDTree(x).sparse_distance_matrix(cKDTree(x), rad, output_type="coo_matrix")
    w = (1 - (q.data / rad) ** 2) ** 2
    w[q.row == q.col] = 0
    matrix = csr_matrix((w, (q.row, q.col)), shape=(n, n))
    return diags(1 / np.maximum(matrix.sum(1).A1, 1e-7)) @ matrix


def centers(z, n):
    # Greedy coverage of signal space. No projection onto physical coordinates.
    x = z[np.random.default_rng(531).choice(len(z), min(7600, len(z)), replace=False)]
    d = np.full(len(x), np.inf)
    chosen = [0]
    for _ in range(n - 1):
        r = x - x[chosen[-1]]
        d = np.minimum(d, np.einsum("ij,ij->i", r, r))
        chosen.append(d.argmax())
    return x[chosen]


def bank(z, c, r):
    q = cKDTree(z).sparse_distance_matrix(cKDTree(c), r, output_type="coo_matrix")
    w = (1 - (q.data / r) ** 2) ** 5
    m = csr_matrix((w, (q.row, q.col)), shape=(len(z), len(c)))
    return diags(1 / np.maximum(m.sum(1).A1, 1e-8)) @ m


def neutral_frames():
    from concurrent.futures import ThreadPoolExecutor

    def frame(seed):
        return neutral(seed, times=[104], cap=18000, **setup(1))[0][104]

    with ThreadPoolExecutor(6) as pool:
        return list(pool.map(frame, range(8000, 8006)))


def fit_all(files, output, rooted=False):
    from scipy.sparse import vstack, diags, eye
    from scipy.sparse.linalg import splu
    from scipy.ndimage import gaussian_filter, map_coordinates

    frames = neutral_frames()
    h = np.concatenate(
        [f[:, 2:5] - f[:, 2:5].mean(0, dtype=float) for f in frames]
    ).astype(float)
    x = np.concatenate([f[:, :2] - f[:, :2].mean(0, dtype=float) for f in frames])
    val, vec = np.linalg.eigh(np.cov(h.T))
    transform = (vec * (0.48 / np.sqrt(val + 0.044**2))) @ vec.T
    print(
        "training cloud",
        len(x),
        np.percentile(np.linalg.norm(x, axis=1), [5, 50, 95, 100]),
        h.std(0),
        val,
    )
    n, r, rad = 2400, 0.102, 0.044
    c = centers(h @ transform, n)
    X = bank(h @ transform, c, r)
    solve = splu((X.T @ X + 0.015 * eye(n)).tocsc()).solve
    blocks = []
    j = 0
    for f in frames:
        blocks.append(contacts(f[:, :2].astype(float), rad) @ X[j : j + len(f)])
        j += len(f)
    send = vstack(blocks).tocsr()
    for name in files:
        xy, pitch = points(name)
        scale = 185
        mask = np.zeros((512, 512))
        # Bilinear deposition of foreground sample areas for offline training.
        shift = np.zeros(2)
        if rooted:
            depth = cKDTree(xy).query_ball_point(xy, 0.085, return_length=True)
            cost = np.linalg.norm(xy - xy.mean(0), axis=1) + np.where(
                depth >= 0.89 * depth.max(), 0, 3
            )
            shift = xy.mean(0) - xy[cost.argmin()]
        p = (xy - xy.mean(0) + shift) * scale + 255.5
        i, j = p.astype(int).T
        a, b = (p - p.astype(int)).T
        for row, col, w in [
            (i, j, (1 - a) * (1 - b)),
            (i + 1, j, a * (1 - b)),
            (i, j + 1, (1 - a) * b),
            (i + 1, j + 1, a * b),
        ]:
            np.add.at(mask, (row, col), w * (scale * pitch) ** 2)

        def moments(width):
            blur = gaussian_filter(mask, scale * width)
            values = [blur, *[d * scale * width for d in np.gradient(blur)]]
            return [map_coordinates(v, (x * scale + 255.5).T, order=1) for v in values]

        Y = np.array(moments(0.036) + moments(0.135)).T
        coeff = solve(X.T @ Y)
        color = target(name, x - shift)
        pig = np.clip(1 - color, 0.016, 0.984)
        drives = (np.log(pig / (1 - pig)) - 1.65 * (pig - 0.5)) / 3.6
        wt = 1 + np.minimum(1.8, 2 * np.linalg.norm(color - color.mean(0), axis=1))
        A = send.T @ diags(wt)
        avg = drives.mean(0)
        dye = splu((A @ send + 0.033 * eye(n)).tocsc()).solve(A @ (drives - avg)) + avg
        weights = np.r_[
            n, r, rad, transform.ravel(), np.c_[c, coeff, dye].ravel()
        ].astype("f")
        weights.astype("<f4").tofile(output / (name.stem + ".bin"))
        print(name.stem, len(weights), flush=True)


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", type=Path, nargs="+")
    parser.add_argument(
        "--rooted",
        action="store_true",
        help="Move the training origin into nearby dense tissue.",
    )
    parser.add_argument("--output", type=Path, default=Path.cwd())
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    fit_all(args.files, args.output, args.rooted)
