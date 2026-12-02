"""Fit a learned value for the opponent's reply from collect.ts logs.

    uv run --with numpy --with scikit-learn python scripts/coach/learned-reply/fit.py \
        <log folder>... [--export src/simulation/ai/replyModelWeights.ts] [--model trees]

Each playout that reached the end of our turn gives one sample: the inputs at
that moment, the position score then (`hand`) and the score after the
opponent's reply (`final`). The target is final - hand. Games are split into
train and test by a hash of their id, so no game is in both.

It prints the held-out fit, the fit on exposed carriers, and the agreement of
the learned search with full Hard on the logged searches of the test games.
"""

import argparse
import gzip
import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np

SAMPLES = 8


def load(folders):
    games = []
    for folder in folders:
        for path in sorted(Path(folder).glob("*.jsonl.gz")):
            with gzip.open(path, "rt") as f:
                lines = [json.loads(line) for line in f if line.strip()]
            header = lines[0]
            searches = {l["id"]: dict(l, main=[], twin=[]) for l in lines if l["t"] == "s"}
            for l in lines:
                if l["t"] == "r":
                    searches[l["s"]]["twin" if l.get("tw") else "main"].append(l["v"])
            games.append({"header": header, "searches": list(searches.values())})
    return games


def is_test(game_id, share=0.3):
    h = int(hashlib.sha256(game_id.encode()).hexdigest()[:8], 16)
    return h / 0xFFFFFFFF < share


def samples(games):
    xs, ys, hands, finals, gids = [], [], [], [], []
    for gi, game in enumerate(games):
        for s in game["searches"]:
            for row in s["main"] + s["twin"]:
                for final, hand, inputs in row:
                    if hand is None:
                        continue
                    xs.append([hand] + inputs)
                    ys.append(final - hand)
                    hands.append(hand)
                    finals.append(final)
                    gids.append(gi)
    return (np.array(xs, dtype=np.float64), np.array(ys), np.array(hands),
            np.array(finals), np.array(gids))


def r2(y, p):
    return 1 - np.mean((y - p) ** 2) / np.var(y) if len(y) > 1 else float("nan")


class Ridge:
    kind = "linear"

    def __init__(self, lam=1.0):
        self.lam = lam

    def fit(self, x, y):
        self.mu = x.mean(0)
        self.sd = x.std(0) + 1e-9
        z = (x - self.mu) / self.sd
        a = z.T @ z + self.lam * len(y) * 1e-4 * np.eye(z.shape[1])
        self.beta = np.linalg.solve(a, z.T @ (y - y.mean()))
        self.b0 = y.mean()
        return self

    def predict(self, x):
        return ((x - self.mu) / self.sd) @ self.beta + self.b0

    def export(self):
        w = self.beta / self.sd
        return {"kind": "linear", "bias": float(self.b0 - (self.mu * w).sum()), "weights": [float(v) for v in w]}


class Trees:
    kind = "trees"

    def __init__(self, **kw):
        from sklearn.ensemble import HistGradientBoostingRegressor
        self.model = HistGradientBoostingRegressor(early_stopping=False, random_state=0, **kw)

    def fit(self, x, y):
        self.model.fit(x, y)
        return self

    def predict(self, x):
        return self.model.predict(x)

    def export(self):
        trees = []
        for (predictor,) in self.model._predictors:
            nodes = []
            for n in predictor.nodes:
                if n["is_leaf"]:
                    nodes.append([float(n["value"])])
                else:
                    nodes.append([int(n["feature_idx"]), float(n["num_threshold"]), int(n["left"]), int(n["right"])])
            trees.append(nodes)
        base = float(np.ravel(self.model._baseline_prediction)[0])
        return {"kind": "trees", "base": base, "trees": trees}


class Net:
    kind = "net"

    def __init__(self, **kw):
        from sklearn.neural_network import MLPRegressor
        self.model = MLPRegressor(random_state=0, early_stopping=True, max_iter=60, **kw)

    def fit(self, x, y):
        self.mu = x.mean(0)
        self.sd = x.std(0) + 1e-9
        self.model.fit((x - self.mu) / self.sd, y)
        return self

    def predict(self, x):
        return self.model.predict((x - self.mu) / self.sd)


def candidates():
    return {
        "linear": lambda: Ridge(1.0),
        "trees-small": lambda: Trees(max_iter=150, learning_rate=0.1, max_leaf_nodes=15, min_samples_leaf=200),
        "trees": lambda: Trees(max_iter=300, learning_rate=0.08, max_leaf_nodes=31, min_samples_leaf=100, l2_regularization=1.0),
        "net": lambda: Net(hidden_layer_sizes=(48, 24), alpha=1e-3),
    }


def halving(rows, value, n):
    total = [0.0] * n
    count = [0] * n
    mean = lambda o: total[o] / count[o] if count[o] else -math.inf
    alive = list(range(n))
    at, rounds = 0, []
    r = 0
    while len(alive) > 1:
        size = SAMPLES if r == 0 else SAMPLES * 2
        chunk = rows[at:at + size]
        at += size
        rounds.append(list(alive))
        for row in chunk:
            for o in alive:
                total[o] += value(row[o])
                count[o] += 1
        if len(chunk) < size:
            break
        kept = sorted(alive, key=lambda o: -mean(o))[: max(1, len(alive) >> 1)]
        if 0 not in kept:
            kept.append(0)
        alive = kept
        if len(alive) == 2 and r > 0:
            break
        r += 1
    rival = sorted(alive, key=lambda o: -mean(o))[0]
    return (rival if mean(rival) > mean(0) else 0), rounds


def full_value(cell):
    return cell[0]


def handed_cells(games):
    return [cell for game in games for s in game["searches"]
            for rows in (s["main"], s["twin"]) for row in rows for cell in row
            if cell[1] is not None]


def learned_values(games, model):
    """Store hand + prediction in each cell's slot 3 and return a reader for it."""
    cells = handed_cells(games)
    preds = model.predict(np.array([[c[1]] + c[2] for c in cells])) if cells else []
    for c, p in zip(cells, preds):
        del c[3:]
        c.append(c[1] + p)
    return lambda cell: cell[3] if cell[1] is not None else cell[0]


def ended(cell):
    return cell[1] if cell[1] is not None else cell[0]


def agreement(games, value):
    same = total = checked = mismatched = 0
    by_kind = {"overruled": [0, 0], "kept": [0, 0]}
    for game in games:
        for s in game["searches"]:
            n = len(s["options"])
            if len(s["main"]) == 0 or n < 2:
                continue
            full, rounds = halving(s["main"], full_value, n)
            if s.get("choice") is not None:
                checked += 1
                mismatched += s["options"][full] != s["choice"] or rounds != s["rounds"]
            pick, _ = halving(s["main"], value, n)
            kept = "kept" if full == 0 else "overruled"
            for kind in (s.get("kind", "?"), game["header"]["gameType"], kept):
                k = by_kind.setdefault(kind, [0, 0])
                k[0] += pick == full
                k[1] += 1
            same += pick == full
            total += 1
    return same, total, checked, mismatched, by_kind


def twin_ceiling(games):
    same = total = 0
    for game in games:
        for s in game["searches"]:
            n = len(s["options"])
            if len(s["twin"]) < 24 or n < 2:
                continue
            full, _ = halving(s["main"], full_value, n)
            twin, _ = halving(s["twin"], full_value, n)
            same += full == twin
            total += 1
    return same, total


def regret(games, value):
    """Mean full-search value lost by `value`'s pick, scored on the twin seeds."""
    lost, total = 0.0, 0
    for game in games:
        for s in game["searches"]:
            n = len(s["options"])
            if len(s["twin"]) < 24 or n < 2:
                continue
            score = [np.mean([row[o][0] for row in s["twin"]]) for o in range(n)]
            full, _ = halving(s["main"], full_value, n)
            pick, _ = halving(s["main"], value, n)
            lost += score[full] - score[pick]
            total += 1
    return lost / max(1, total), total


def noise_ceiling(x, y):
    """Within-group variance of y over playouts with identical inputs."""
    groups = {}
    for row, target in zip(map(tuple, x), y):
        groups.setdefault(row, []).append(target)
    shared = [g for g in groups.values() if len(g) > 1]
    n = sum(len(g) for g in shared)
    within = sum(np.var(g) * len(g) for g in shared) / max(1, n - len(shared)) if shared else float("nan")
    pooled = np.concatenate([np.array(g) for g in shared]) if shared else np.array([0.0])
    return n, 1 - within / np.var(pooled), within


def exposed_mask(x, names):
    col = {n: i + 1 for i, n in enumerate(names)}
    return (x[:, col["ballOurs"]] == 1) & (x[:, col["threatsFree"]] >= 1)


def report_fit(name, y, p, hand, final, mask):
    print(f"  {name:12s} R2(delta) {r2(y, p):+.4f}  R2(final) {r2(final, hand + p):+.4f}"
          f"  rmse {math.sqrt(np.mean((y - p) ** 2)):.4f}"
          f"  exposed: R2 {r2(y[mask], p[mask]):+.4f} mean y {y[mask].mean():+.4f} mean p {p[mask].mean():+.4f}")


def calibration(y, p, mask, bins=5):
    order = np.argsort(p[mask])
    ys, ps = y[mask][order], p[mask][order]
    for chunk_y, chunk_p in zip(np.array_split(ys, bins), np.array_split(ps, bins)):
        print(f"    predicted {chunk_p.mean():+.3f}  realised {chunk_y.mean():+.3f}  n {len(chunk_y)}")


def export_ts(model, path, names):
    data = model.export()
    lines = [
        'import type { ReplyModel } from "./replyModel";',
        "",
        f"export const REPLY_MODEL: ReplyModel = {json.dumps(data, separators=(',', ':'))};",
        "",
    ]
    Path(path).write_text("\n".join(lines))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folders", nargs="+")
    ap.add_argument("--export")
    ap.add_argument("--model", default="trees")
    ap.add_argument("--vectors")
    args = ap.parse_args()
    games = load(args.folders)
    names = games[0]["header"]["inputs"]
    train = [g for g in games if not is_test(g["header"]["id"])]
    test = [g for g in games if is_test(g["header"]["id"])]
    print(f"games: {len(train)} train, {len(test)} test; types "
          f"{sorted({g['header']['gameType'] for g in games})}")
    xt, yt, ht, ft, _ = samples(train)
    xv, yv, hv, fv, _ = samples(test)
    mask = exposed_mask(xv, names)
    print(f"samples: {len(yt)} train, {len(yv)} test, exposed carriers {mask.sum()} "
          f"({mask.mean():.1%}); mean delta test {yv.mean():+.4f}, sd {yv.std():.4f}")
    n, ceiling, within = noise_ceiling(xv, yv)
    print(f"noise: {n} test samples share their exact inputs with another; within-group sd {math.sqrt(within):.4f};"
          f" best possible R2(delta) on them {ceiling:+.4f}")
    print("held-out fit (delta = score after reply - score at end of our turn):")
    report_fit("zero", yv, np.zeros_like(yv), hv, fv, mask)
    report_fit("mean", yv, np.full_like(yv, yt.mean()), hv, fv, mask)
    fitted = {}
    for name, make in candidates().items():
        model = make().fit(xt, yt)
        fitted[name] = model
        report_fit(name, yv, model.predict(xv), hv, fv, mask)
    chosen = fitted[args.model]
    print(f"exposed-carrier calibration, {args.model}:")
    calibration(yv, chosen.predict(xv), mask)
    print("exposed-carrier calibration, zero (end-of-turn score):")
    calibration(yv, np.zeros_like(yv), mask)

    print("agreement with full Hard on test-game searches:")
    same, total = twin_ceiling(test)
    print(f"  full Hard vs full Hard on fresh dice: {same}/{total} = {same / max(1, total):.1%}")
    references = {"planner": lambda cell: 0.0, "zero": ended}
    for name in list(references) + list(fitted):
        value = references[name] if name in references else learned_values(test, fitted[name])
        same, total, checked, mismatched, by_kind = agreement(test, value)
        lost, n = regret(test, value)
        kinds = ", ".join(f"{k} {a}/{b}" for k, (a, b) in sorted(by_kind.items()))
        print(f"  {name:12s} {same}/{total} = {same / max(1, total):.1%} ({kinds});"
              f" regret on twin dice {lost:+.4f} TD over {n}")
    print(f"  replay check: simulated full pick differs from the logged choice in {mismatched} of {checked}")
    if args.export:
        export_ts(chosen, args.export, names)
        print(f"wrote {args.export}")
    if args.vectors:
        pick = np.linspace(0, len(yv) - 1, 20).astype(int)
        Path(args.vectors).write_text(json.dumps([
            {"inputs": xv[i].tolist(), "prediction": float(chosen.predict(xv[i:i + 1])[0])} for i in pick
        ]))


if __name__ == "__main__":
    sys.exit(main())
