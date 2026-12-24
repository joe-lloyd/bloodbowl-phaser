"""Fit what each roll is worth to the side that throws it, from the shards collect.ts wrote. Needs numpy.

Every game gives one equation: side 0's result is the sum over its rolls of surprise times worth. Surprise is success
minus chance, signed for side 0, so it averages zero whatever the worth, and worth may use anything known before the
dice land. Boosted trees learn that worth. A fifth of the pairs is held out to report how many games the fit saves.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

BINS = 32
HELD_OUT = 5


def load(folders):
    views, surprise, games = [], [], []
    for folder in folders:
        for file in sorted(Path(folder).glob("*/games.json")):
            meta = json.loads(file.read_text())
            views.append(np.fromfile(file.with_name("views.u8"), np.uint8).reshape(-1, len(meta["features"])))
            surprise.append(np.fromfile(file.with_name("surprises.f32"), np.float32))
            games += [{**g, "pair": f"{folder}/{g['pair']}"} for g in meta["games"]]
    owner = np.repeat(np.arange(len(games)), [g["rolls"] for g in games])
    return meta["features"], np.concatenate(views).T, np.concatenate(surprise), owner, games


def best_split(pull, mass, args):
    """The feature and cut with the largest gain, from the (feature, bin) sums of one node."""
    total, whole = pull[0].sum(), mass[0].sum()
    left, seen = np.cumsum(pull, 1)[:, :-1], np.cumsum(mass, 1)[:, :-1]
    allowed = (seen >= args.least) & (whole - seen >= args.least)
    gain = np.where(allowed, left ** 2 / (seen + args.ridge) + (total - left) ** 2 / (whole - seen + args.ridge), 0)
    feature, cut = np.unravel_index(np.argmax(gain), gain.shape)
    return (int(feature), int(cut)) if gain[feature, cut] > total ** 2 / (whole + args.ridge) else None


def grow(views, pull, mass, args):
    """One tree, as [feature, cut, left child, worth] nodes with feature -1 on a leaf, and the worth it gives each roll."""
    nodes, worth = [[-1, 0, 0, 0]], np.zeros(len(pull))
    todo = [(0, 0, np.arange(len(pull)))]
    while todo:
        node, depth, rows = todo.pop()
        g, m = pull[rows], mass[rows]
        split = None
        if depth < args.depth and m.sum() >= 2 * args.least:
            sums = [[np.bincount(view[rows], w, BINS) for view in views] for w in (g, m)]
            split = best_split(np.array(sums[0]), np.array(sums[1]), args)
        if split is None:
            nodes[node][3] = round(args.rate * g.sum() / (m.sum() + args.ridge), 5)
            worth[rows] = nodes[node][3]
            continue
        nodes[node] = [*split, len(nodes), 0]
        right = views[split[0]][rows] > split[1]
        todo += [(len(nodes), depth + 1, rows[~right]), (len(nodes) + 1, depth + 1, rows[right])]
        nodes += [[-1, 0, 0, 0], [-1, 0, 0, 0]]
    return nodes, worth


def games_saved(result, luck, games):
    """How many times fewer games give the same error, over the blocks a study scores: a pair's games, for the candidate."""
    _, block = np.unique([g["pair"] for g in games], return_inverse=True)
    side = np.array([1 if g["leg"] % 4 in (0, 3) else -1 for g in games])
    spread = [np.var(np.bincount(block, side * points) / np.bincount(block)) for points in (result, result - luck)]
    return spread[0] / spread[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("collected", nargs="+", help="output folders of collect.ts, one per lab")
    parser.add_argument("--reports", type=Path, nargs="+", required=True,
                        help="the labs' report folders; score.py refuses a lab the trees learned from")
    parser.add_argument("--out", type=Path, default=Path(__file__).with_name("trees.json"))
    parser.add_argument("--trees", type=int, default=100)
    parser.add_argument("--depth", type=int, default=6)
    parser.add_argument("--rate", type=float, default=0.1)
    parser.add_argument("--ridge", type=float, default=200)
    parser.add_argument("--least", type=float, default=400, help="the least summed squared surprise in a leaf")
    args = parser.parse_args()
    labs = [{"report": "/".join(r.parts[-3:]), "results": json.loads((r / "provenance.json").read_text())["results_sha256"]}
            for r in args.reports]
    features, views, surprise, owner, games = load(args.collected)
    result = np.array([np.sign(g["score"][0] - g["score"][1]) / 2 for g in games])
    held = np.array([hashlib.sha256(g["pair"].encode()).digest()[0] % HELD_OUT == 0 for g in games])
    luck, trees = np.zeros(len(games)), []
    fitted = ~held[owner]
    mass = np.where(fitted, surprise ** 2, 0)
    for number in range(1, args.trees + 1):
        pull = np.where(fitted, surprise * (result - luck)[owner], 0)
        nodes, worth = grow(views, pull, mass, args)
        trees.append(nodes)
        luck += np.bincount(owner, surprise * worth, len(games))
        if number % 10 == 0:
            saved = [games_saved(result[m], luck[m], [g for g, keep in zip(games, m) if keep]) for m in (~held, held)]
            print(f"{number} trees: {saved[0]:.2f} times fewer games on the pairs it learned from, {saved[1]:.2f} on the others", flush=True)
    args.out.write_text(json.dumps({"labs": labs, "features": features, "games": len(games), "trees": trees}, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
