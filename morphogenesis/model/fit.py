"""Fit the continuous model to the alpha mask of one PNG. See README.md."""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import sparse
from scipy.linalg import solve
from scipy.ndimage import gaussian_filter
from scipy.spatial.distance import cdist

from engine import chem, run


def points(name):
    with Image.open(name) as image:
        alpha = image.convert("RGBA").getchannel("A")
    n = max(alpha.size)
    mask = Image.new("L", (n, n))
    mask.paste(alpha, ((n - alpha.width)//2, (n - alpha.height)//2))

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


def project(x):
    # A column deposits a unit particle on a 96-pixel canvas.
    p = np.clip((x - x.mean(0)) * 42 + 47.5, 0, 94.999)
    lo = p.astype(int)
    a, b = (p - lo).T
    y = (lo[:, 0] + 96 * lo[:, 1])[None] + np.array([0, 1, 96, 97])[:, None]
    m = np.stack([(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b])
    return sparse.csr_matrix(
        (m.ravel(), (y.ravel(), np.tile(np.arange(len(x)), 4))), shape=(96**2, len(x))
    )


def fit(frames, name="lizard", terms=384, spread=1.0, reg=0.00014):
    # Only use aggregate pixel densities. No alignment of signal channels to axes.
    target, pixel = points(name)
    goal = gaussian_filter(
        (project(target) @ np.full(len(target), (42 * pixel) ** 2)).reshape(96, 96),
        0.95,
    ).ravel()
    rng = np.random.default_rng(449)
    hs = np.concatenate([f[:, 2:5] for f in frames]).astype(float)
    candidates = hs[rng.choice(len(hs), min(len(hs), 4800), replace=False)]
    dist = np.full(len(candidates), np.inf)
    where = [0]
    for _ in range(terms - 1):
        v = candidates - candidates[where[-1]]
        dist = np.minimum(dist, np.einsum("ij,ij->i", v, v))
        where.append(dist.argmax())
    centers = candidates[where]
    inv = 1 / (max(1.0e-4, np.sqrt(np.median(dist))) * spread * 2.8) ** 2
    gram = np.zeros((terms, terms))
    rhs = np.zeros(terms)
    for f in frames:
        h = f[:, 2:5].astype(float)
        mat = project(f[:, :2].astype(float))
        mass = mat @ np.ones(len(h))
        ids = np.flatnonzero(mass > 0.04)
        mat = mat[ids]
        scale = mass[ids].clip(0.1)
        response = (1 + cdist(h, centers, "sqeuclidean") * inv) ** -2
        pred = (mat @ response) / scale[:, None]
        gram += pred.T @ pred
        rhs += pred.T @ goal[ids]
    sol = solve(gram + np.eye(terms) * reg * len(hs), rhs, assume_a="pos")
    return np.r_[0, np.c_[centers, np.full(terms, inv), sol].ravel()].astype("f")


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


def train(p, name="lizard", terms=384):
    step = round(0.023 / p["spacing"] * 107)
    frames = [
        run(seed=s, times=[step], cap=18000, **p)[0][step] for s in range(100, 103)
    ]
    return fit(frames, name, terms)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Usage: python fit.py input.png output.f32")
    config = setup(1)
    table = train(config, sys.argv[1])
    table.astype("<f4").tofile(sys.argv[2])
    config.update(threshold=0.61, lower=0.37)
    frames, _, _ = run(11000, times=[160], table=table, **config)
    print(Path(sys.argv[1]).stem, len(frames[160]), "cells at step 160")
