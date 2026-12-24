"""Fit the dice-luck weights that score.py --luck subtracts. Python standard library only.

Each argument is a report folder whose team-games.csv has luck columns (report.py --luck). Every game gives one
equation: side 0's points minus a half is the weighted sum of side 0's luck minus side 1's, one weight per roll type.
Luck is successes minus chance, so it averages zero whatever the coaches do, and any weights leave the score unbiased.
Fit on old labs only. score.py refuses a lab the weights were fitted on.

The Position column is an experiment: luck-ledger.ts --position replays each dice command with every outcome forced
and books the position score of what happened minus their average, as poker's AIVAT does. Fit it with --kinds.
"""
import argparse
import collections
import json
from pathlib import Path

from score import read_folder, results_digest

RIDGE = 1.0
KINDS = {"exact": lambda kind: kind not in ("Position", "Worth"), "position": lambda kind: kind == "Position", "both": lambda kind: True}


def equations(folder):
    rows, _ = read_folder(folder)
    games = collections.defaultdict(dict)
    for row in rows:
        games[row["game"]][int(row["side"])] = row
    kinds = [column[5:] for column in rows[0] if column.startswith("luck:")] if rows else []
    if not kinds:
        raise SystemExit(f"{folder}: team-games.csv has no luck columns; rebuild it with report.py --luck")
    for sides in games.values():
        if len(sides) == 2:
            yield ({kind: float(sides[0]["luck:" + kind]) - float(sides[1]["luck:" + kind]) for kind in kinds},
                   float(sides[0]["points"]) - .5)


def solve(matrix, vector):
    size = len(vector)
    rows = [matrix[i][:] + [vector[i]] for i in range(size)]
    for col in range(size):
        pivot = max(range(col, size), key=lambda r: abs(rows[r][col]))
        rows[col], rows[pivot] = rows[pivot], rows[col]
        for r in range(size):
            if r != col and rows[col][col]:
                factor = rows[r][col] / rows[col][col]
                rows[r] = [a - factor * b for a, b in zip(rows[r], rows[col])]
    return [rows[i][size] / rows[i][i] if rows[i][i] else 0.0 for i in range(size)]


def fit(folders, kinds="exact", ridge=RIDGE):
    missing = [str(folder) for folder in folders if not results_digest(folder)]
    if missing:
        raise SystemExit("No provenance.json, so score.py could not refuse these labs later: " + ", ".join(missing))
    data = [eq for folder in folders for eq in equations(folder)]
    kinds = sorted({kind for x, _ in data for kind in x if x[kind] and KINDS[kinds](kind)})
    gram = [[sum(x.get(a, 0) * x.get(b, 0) for x, _ in data) + (ridge if a == b else 0) for b in kinds] for a in kinds]
    moment = [sum(x.get(a, 0) * y for x, y in data) for a in kinds]
    weights = dict(zip(kinds, solve(gram, moment)))
    residual = sum((y - sum(w * x.get(k, 0) for k, w in weights.items())) ** 2 for x, y in data)
    total = sum(y * y for _, y in data)
    return {"ridge": ridge, "labs": [{"report": folder.name, "results": results_digest(folder)} for folder in folders],
            "games": len(data), "explained": 1 - residual / total if total else 0.0,
            "weights": {k: round(w, 6) for k, w in sorted(weights.items(), key=lambda kw: -abs(kw[1]))}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("reports", type=Path, nargs="+")
    parser.add_argument("--out", type=Path, default=Path(__file__).with_name("luck-weights.json"))
    parser.add_argument("--kinds", choices=KINDS, default="exact",
                        help="exact: each roll priced from its target; position: the experimental position ledger")
    parser.add_argument("--ridge", type=float, default=RIDGE,
                        help="shrinks each weight toward zero; a rare roll type's weight shrinks most")
    args = parser.parse_args()
    result = fit(args.reports, args.kinds, args.ridge)
    args.out.write_text(json.dumps(result, indent=2) + "\n")
    print(f"{result['games']} games, {100 * result['explained']:.1f}% of the result explained, {args.out}")
