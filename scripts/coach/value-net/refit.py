"""Refit a linear end-of-turn score from collect.ts or refeature.ts shards, with numpy only.

Reads Y.f32, K.i32 and features.json under <data>/<match type>/<shard>/, holds out the games whose
seed ends in 0, fits the features to the score where the full playout stopped, and writes
refit.json (for apply_refit.py) and report.txt.

    python3 refit.py <data dir> <out dir>
"""

import json
import sys
from pathlib import Path

import numpy as np

K_WIDTH = 3


def seeds_of(k):
    return k[:, 0].view(np.uint32).astype(np.int64)


def split(k):
    last = seeds_of(k) % 10
    return last == 0, last == 1, last >= 2


def linear_refit(f, base, y, train):
    design = np.concatenate([np.ones((len(f), 1), np.float32), f], 1).astype(np.float64)
    a = design[train]
    w = np.linalg.solve(a.T @ a + np.eye(a.shape[1]) * 1e-3, a.T @ y[train].astype(np.float64))
    return design @ w, w


def refit_weights(w, names):
    weights = {"bias": float(w[0])}
    for name, value in zip(names, w[1:]):
        weights[name] = float(value) - (1.0 if name == "lead" else 0.0)
    return weights


def load(data_dir):
    names, ys, ks = None, [], []
    for shard in sorted(Path(data_dir).glob("*/*")):
        if not (shard / "features.json").exists():
            continue
        shard_names = json.loads((shard / "features.json").read_text())
        names = names or shard_names
        if shard_names != names:
            raise SystemExit(f"{shard}: its features differ from the first shard's")
        y = np.fromfile(shard / "Y.f32", dtype=np.float32).reshape(-1, len(names) + 3)
        k = np.fromfile(shard / "K.i32", dtype=np.int32).reshape(-1, K_WIDTH)
        rows = min(len(y), len(k))
        ys.append(y[:rows])
        ks.append(k[:rows])
    if not ys:
        raise SystemExit(f"{data_dir}: no shards with features.json")
    return names, np.concatenate(ys), np.concatenate(ks)


def line(name, pred, y, mask):
    error = pred[mask] - y[mask]
    return f"  {name:<28} rmse {np.sqrt(np.mean(error ** 2)):.4f}  bias {np.mean(error):+.4f}  rows {mask.sum()}"


def report(names, y_all, k, refit_pred):
    y, base = y_all[:, 0], y_all[:, 1]
    test = split(k)[0]
    half2 = k[:, 2] == 1
    lines = [f"rows {len(y)}, games {len(np.unique(seeds_of(k)))}, held out {test.sum()} rows (seeds ending in 0)"]
    for label, mask in [("held out", test), ("held out, first half", test & ~half2), ("held out, second half", test & half2)]:
        lines.append(label)
        lines.append(line("evaluate at the hand-over", base, y, mask))
        lines.append(line("refit", refit_pred, y, mask))
    return lines


def main():
    data, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    names, y_all, k = load(data)
    test = split(k)[0]
    refit_pred, w = linear_refit(y_all[:, 2:2 + len(names)], y_all[:, 1], y_all[:, 0], ~test)
    weights = refit_weights(w, names)
    (out / "refit.json").write_text(json.dumps(weights, indent=2))
    lines = report(names, y_all, k, refit_pred) + [f"  {name}: {value:+.4f}" for name, value in weights.items()]
    (out / "report.txt").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
