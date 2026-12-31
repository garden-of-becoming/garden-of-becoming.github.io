import ctypes as ct
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE
lib = ct.CDLL(str(OUT / "live.so"))
I, P = ct.c_int, ct.c_void_p
lib.trial.argtypes = [ct.c_uint, P, P, P, I, P, I, I, I, I, I, I, P, P, P, P]
lib.trial.restype = I
DEFAULT = {
    "radius": 0.132,
    "spacing": 0.023,
    "repel": 0.11,
    "adhesion": 0.0025,
    "rate": 0.41,
    "spread": 0.94,
    "threshold": 0.53,
    "mortality": 0.05,
    "lower": 0.22,
    "cycles": 3,
    "diff": 0.75,
    "memory": 0.87,
    "loss": 0.00005,
    "source": 0.035,
    "mode": 0,
}


def chem(seed):
    return np.random.default_rng(seed).normal(size=(3, 3)).astype("f")


def run(
    seed=42,
    times=(0, 10, 20, 40, 80, 120, 160),
    law=None,
    table=None,
    rbf=True,
    mask=0,
    treatment=0,
    onset=0,
    cut=-1,
    shift=(0, 0),
    cap=8500,
    **kwargs,
):
    if law is None:
        law = chem(1)
    if table is None:
        table = np.zeros(1, "f")
    w = np.ascontiguousarray(law, "f")
    p = np.ascontiguousarray(table, "f")
    if kwargs.keys() - DEFAULT.keys():
        raise ValueError("Unknown setting")
    cfg = np.array(list((DEFAULT | kwargs).values()), "f")
    ts = np.ascontiguousarray(times, "i")
    if (
        cfg.shape != (15,)
        or not np.isfinite(cfg).all()
        or cfg[-1] not in range(5)
        or cfg[0] <= 0
        or cfg[1] <= 0
    ):
        raise ValueError("Invalid rule settings")
    if (
        w.size != (36 if cfg[-1] == 4 else 9)
        or p.size % 5 != 1
        or not np.isfinite(w).all()
        or not np.isfinite(p).all()
    ):
        raise ValueError("Invalid model")
    if (
        ts.ndim != 1
        or not len(ts)
        or ts[0] < 0
        or ts[-1] > 8192
        or (np.diff(ts) <= 0).any()
        or cap < 1
    ):
        raise ValueError("Expected increasing nonnegative snapshot times")
    if np.shape(shift) != (2,) or not np.isfinite(shift).all():
        raise ValueError("Invalid shift")
    x = np.empty((cap * len(ts), 10), "f")
    prev = np.empty(len(x), "i")
    log = np.zeros((ts[-1] + 1, 4), "i")
    tx = np.array(shift, "f")
    n = lib.trial(
        seed,
        cfg.ctypes.data,
        w.ctypes.data,
        p.ctypes.data,
        (p.size // 5) * (-1 if rbf else 1),
        ts.ctypes.data,
        len(ts),
        cap,
        mask,
        treatment,
        onset,
        cut,
        tx.ctypes.data,
        x.ctypes.data,
        log.ctypes.data,
        prev.ctypes.data,
    )
    if n < 0:
        raise RuntimeError("overflow" if n == -2 else "extinction")
    assert np.array_equal(log[:, 0], 1 + np.cumsum(log[:, 1] - log[:, 2] - log[:, 3]))
    ends = log[ts, 0].cumsum()[:-1]
    return (
        dict(zip(ts, np.split(x[:n], ends), strict=True)),
        log,
        dict(zip(ts, np.split(prev[:n], ends), strict=True)),
    )
