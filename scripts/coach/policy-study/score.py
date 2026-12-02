"""Score policy-lab reports by the ship rule. Python standard library only.

Each argument is a report folder holding team-games.csv. Several folders pool, one per game type.
The interval resamples whole blocks 2,000 times with seed 7, as the orchestrator always has.
"""
import argparse
import bisect
import collections
import csv
import json
import random
import sys
from pathlib import Path

from report import UNKNOWN_FEATURES, team_features

FLOOR = 60
DRAWS = 2000

BUCKETS = {
    "mean_ma": ((5.5, 6.1), ("low", "Mean MA under 5.5"), ("mid", "Mean MA 5.5 to 6.1"), ("high", "Mean MA 6.1 or more")),
    "mean_st": ((3.0, 3.25), ("low", "Mean ST under 3"), ("mid", "Mean ST 3 to 3.25"), ("high", "Mean ST 3.25 or more")),
    "mean_av": ((8.4, 8.9), ("low", "Mean AV under 8.4"), ("mid", "Mean AV 8.4 to 8.9"), ("high", "Mean AV 8.9 or more")),
    "dodge_share": ((0.01, 0.3), ("none", "No Dodge"), ("some", "Dodge on under 30% of players"),
                    ("many", "Dodge on 30% or more of players")),
    "big_guys": ((1,), ("none", "No big guy, ST 5+"), ("some", "A big guy, ST 5+")),
    "passer": ((1,), ("no", "No passer, PA 3+ or Pass"), ("yes", "A passer, PA 3+ or Pass")),
    "stunty_share": ((0.01,), ("none", "No Stunty"), ("some", "Some Stunty")),
    "depleted": ((1,), ("no", "Full squad"), ("yes", "Best ball carriers out")),
}


def bucket_of(feature, value):
    cuts, *names = BUCKETS[feature]
    return f"{feature}:{names[bisect.bisect_right(cuts, float(value))][0]}"


def in_bucket(bucket):
    feature = bucket.split(":")[0]
    return lambda row: bucket_of(feature, row[feature]) == bucket


def one_sided(manifest):
    """The candidate at Hard against a frozen coach that is not Hard: an arm of the one-sided pilot."""
    return manifest.get("candidate") == "hard" and manifest.get("opponent") != "hard"


def read_folder(folder, game_type=None):
    """Rows and whether they carry features. A report saved before features has neither columns nor manifest."""
    manifest_file = folder / "manifest.json"
    if manifest_file.exists() and one_sided(json.loads(manifest_file.read_text())):
        sys.exit(f"{folder} is an arm of a one-sided Hard pilot, a screen with no ship verdict; score it with one_sided.py")
    with (folder / "team-games.csv").open() as source:
        rows = list(csv.DictReader(source))
    for row in rows:
        row.setdefault("depleted", "0")
    if rows and all(rows[0].get(column, "") != "" for column in (*UNKNOWN_FEATURES, "game_type")):
        return rows, True
    if not manifest_file.exists():
        for row in rows:
            row["game_type"] = row.get("game_type") or game_type or "unknown"
        return rows, False
    manifest = json.loads(manifest_file.read_text())
    teams = {v["id"]: v["team"] for v in manifest["variants"] if "team" in v}
    for row in rows:
        if row["variant"] not in teams:
            sys.exit(f"{folder}: the manifest has no team for {row['variant']}")
        row.update(game_type=manifest["gameType"], **team_features(teams[row["variant"]]))
    return rows, True


def folder_rows(folders, game_types=None):
    """Every folder's rows, each block keyed by its folder, and whether all of them carry features."""
    rows, recorded = [], True
    for index, folder in enumerate(folders):
        own, own_recorded = read_folder(folder, (game_types or {}).get(folder))
        recorded = recorded and own_recorded
        for row in own:
            row["blk"] = f"{index}/{row['block']}"
            rows.append(row)
    return rows, recorded


class Scorer:
    """Every group resamples the same block draws, so a group's interval matches a fresh reseed."""

    def __init__(self, rows, recorded=True):
        self.rows = rows
        self.recorded = recorded
        self.keys = list(dict.fromkeys(r["blk"] for r in self.rows))
        position = {k: i for i, k in enumerate(self.keys)}
        rng = random.Random(7)
        self.draws = []
        for _ in range(DRAWS):
            counts = collections.Counter(position[rng.choice(self.keys)] for _ in self.keys)
            self.draws.append(counts)
        self.position = position

    def tally(self, select):
        sums = collections.defaultdict(lambda: [0.0, 0, 0.0, 0])
        for r in self.rows:
            if select(r):
                s = sums[self.position[r["blk"]]]
                if r["policy"] == "candidate":
                    s[0] += float(r["points"])
                    s[1] += 1
                else:
                    s[2] += float(r["points"])
                    s[3] += 1
        return sums

    def estimate(self, select, scale=1):
        sums = self.tally(select)
        def change(weight):
            c = nc = f = nf = 0.0
            for block, (pc, n1, pf, n2) in sums.items():
                m = weight(block)
                c, nc, f, nf = c + m * pc, nc + m * n1, f + m * pf, nf + m * n2
            return scale * (c / nc - f / nf) if nc and nf else None
        value = change(lambda block: 1)
        boot = sorted(v for v in (change(draw.__getitem__) for draw in self.draws) if v is not None)
        low, high = (boot[int(.025 * len(boot))], boot[int(.975 * len(boot)) - 1]) if boot else (value, value)
        matches = sum(s[1] for s in sums.values())
        return {"teamMatches": matches, "blocks": len(sums), "change": value, "low": low, "high": high}


def bucket_rows(scorer):
    rows = []
    for feature, (_, *names) in BUCKETS.items():
        for name, label in names:
            select = in_bucket(f"{feature}:{name}")
            rosters = sorted({r["roster"] for r in scorer.rows if select(r)})
            if not rosters:
                continue
            score = scorer.estimate(select)
            scored = score["teamMatches"] >= FLOOR
            rows.append({"id": f"{feature}:{name}", "label": label, **score, "scored": scored,
                         "flagged": scored and score["high"] < 0, "rosters": rosters})
    return rows


def replicated(buckets, replications):
    for row in buckets:
        folders = replications.get(row["id"])
        if not row["flagged"] or not folders:
            row["replication"] = None
            continue
        score = Scorer(*folder_rows(folders)).estimate(in_bucket(row["id"]))
        if score["change"] is None:
            sys.exit(f"The replication of {row['id']} holds no team-matches in that bucket")
        row["replication"] = {**score, "stands": score["high"] < 0}


def verdict(pooled, game_types, buckets):
    reasons = []
    if pooled["change"] < 0:
        reasons.append(f"The pooled change is {100 * pooled['change']:+.2f}, below zero.")
    reasons += [f"{g['gameType']} lies wholly below zero, {100 * g['high']:+.2f} at most."
                for g in game_types if g["high"] < 0]
    reasons += [f"{b['label']} is wholly below zero in the lab and in its replication."
                for b in buckets if b["replication"] and b["replication"]["stands"]]
    if reasons:
        return "fails", reasons
    pending = [b for b in buckets if b["flagged"] and not b["replication"]]
    if pending:
        return "replicate", [f"{b['label']} is wholly below zero; replicate it on fresh seeds." for b in pending]
    return "passes", []


def score(folders, replications=None, focus=None, game_types=None):
    scorer = Scorer(*folder_rows(folders, game_types))
    games = len({r["blk"].split("/")[0] + r["game"] for r in scorer.rows})
    pooled = {"games": games, **scorer.estimate(lambda r: True, .5)}
    game_types = [{"gameType": t, "games": len({r["game"] for r in scorer.rows if r["game_type"] == t}),
                   **scorer.estimate(lambda r, t=t: r["game_type"] == t, .5)}
                  for t in dict.fromkeys(r["game_type"] for r in scorer.rows)]
    buckets = bucket_rows(scorer) if scorer.recorded else []
    replicated(buckets, replications or {})
    rosters = [{"roster": ro, **scorer.estimate(lambda r, ro=ro: r["roster"] == ro)}
               for ro in sorted({r["roster"] for r in scorer.rows}) if not focus or ro in focus]
    state, reasons = verdict(pooled, game_types, buckets)
    return {"pooled": pooled, "gameTypes": game_types, "buckets": buckets, "featuresRecorded": scorer.recorded,
            "rosters": rosters, "verdict": state, "reasons": reasons}


def span(e, unit=100, digits=1):
    return f"change={unit * e['change']:+.{digits}f} [{unit * e['low']:+.{digits}f}, {unit * e['high']:+.{digits}f}]"


def text(result):
    p = result["pooled"]
    lines = [f"pooled games={p['games']} {span(p, digits=2)} (points share, half of cand-minus-frozen)"]
    lines += [f"{g['gameType']:22s} games={g['games']:4d} {span(g, digits=2)}" for g in result["gameTypes"]]
    lines.append("buckets, change is cand-minus-frozen as for rosters; flagged when scored and wholly below zero"
                 if result["featuresRecorded"] else "buckets: features not recorded in these reports")
    for b in result["buckets"]:
        mark = "FLAGGED" if b["flagged"] else "" if b["scored"] else f"not scored, under {FLOOR}"
        lines.append(f"{b['id']:22s} team-matches={b['teamMatches']:4d} {span(b)} {mark}".rstrip())
        if b["replication"]:
            lines.append(f"  replication team-matches={b['replication']['teamMatches']:4d} {span(b['replication'])}"
                         f" {'stands' if b['replication']['stands'] else 'cleared'}")
    lines.append("rosters, a diagnostic and never a veto")
    lines += [f"{r['roster']:22s} team-matches={r['teamMatches']:4d} {span(r)}" for r in result["rosters"]]
    lines.append(f"verdict: {result['verdict']}")
    lines += [f"  {reason}" for reason in result["reasons"]]
    types = ",".join(g["gameType"] for g in result["gameTypes"])
    for b in result["buckets"]:
        if b["flagged"] and not b["replication"]:
            lines.append(f"replicate {b['id']} in {types}: run.ts --rosters \"{','.join(b['rosters'])}\""
                         f" then --replication {b['id']}=<report>")
    return "\n".join(lines)


def game_type_arg(value):
    folder, _, game_type = value.rpartition("=")
    if not folder or not game_type:
        raise argparse.ArgumentTypeError(f"expected REPORT=GAME_TYPE, got {value}")
    return Path(folder), game_type


def replication_arg(value):
    bucket, _, folder = value.partition("=")
    feature = bucket.split(":")[0]
    if feature not in BUCKETS or not folder:
        raise argparse.ArgumentTypeError(f"expected BUCKET=REPORT with a bucket such as dodge_share:none, got {value}")
    return bucket, Path(folder)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("reports", type=Path, nargs="+")
    parser.add_argument("--replication", type=replication_arg, action="append", default=[],
                        help="BUCKET=REPORT: a flagged bucket's replication; repeat to pool game types")
    parser.add_argument("--game-type", type=game_type_arg, action="append", default=[],
                        help="REPORT=GAME_TYPE for a report that records no game type")
    parser.add_argument("--focus", help="comma-separated rosters to list; the rule still reads every row")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    replications = collections.defaultdict(list)
    for bucket, folder in args.replication:
        replications[bucket].append(folder)
    result = score(args.reports, replications, args.focus.split(",") if args.focus else None, dict(args.game_type))
    print(json.dumps(result) if args.json else text(result))
