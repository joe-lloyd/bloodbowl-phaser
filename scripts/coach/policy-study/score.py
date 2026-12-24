"""Score policy-lab reports by the ship rule. Python standard library only.

Each argument is a report folder holding team-games.csv. Several folders pool, one per game type.
The interval resamples whole blocks 2,000 times with seed 7, as the orchestrator always has.
The verdict reads the net-of-luck line, from each roll's worth or, in older reports, the weights in luck-weights.json.
The plain line prints beside it.
"""
import argparse
import bisect
import collections
import csv
import hashlib
import json
import math
import random
import sys
from pathlib import Path

from report import UNKNOWN_FEATURES, team_features

FLOOR = 60
DRAWS = 2000
WEIGHTS = Path(__file__).with_name("luck-weights.json")
WORTH = Path(__file__).parents[1] / "roll-worth" / "trees.json"
LOOK_EVERY = 5
STOP_AT = (0.05, 0.95)
STOP_MIN_BLOCKS = 20
LOOK_SALT = b"look "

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


def read_folder(folder, game_type=None):
    """Rows and whether they carry features. A report saved before features has neither columns nor manifest."""
    with (folder / "team-games.csv").open() as source:
        rows = list(csv.DictReader(source))
    for row in rows:
        row.setdefault("depleted", "0")
    if rows and all(rows[0].get(column, "") != "" for column in (*UNKNOWN_FEATURES, "game_type")):
        return rows, True
    manifest_file = folder / "manifest.json"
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


def results_digest(folder):
    provenance = folder / "provenance.json"
    return json.loads(provenance.read_text())["results_sha256"] if provenance.exists() else None


def look_order(pairs):
    """The stopping rule's order. Salted, because schedule.ts picks the depleted pairs by the bare hash."""
    return sorted(pairs, key=lambda pair: (hashlib.sha256(LOOK_SALT + pair.encode()).digest()[:4], pair))


def read_luck(file):
    """The weights per roll type, and beside the default ones the Worth column that games record since 24 December 2026."""
    luck = json.loads(file.read_text())
    if file == WEIGHTS:
        luck["worth"] = {"labs": json.loads(WORTH.read_text())["labs"], "weights": {"Worth": 1}}
    return luck


def subtract_luck(folder, rows, luck):
    """Take each team's predicted dice luck off its points. The two rows of a game move by opposite amounts."""
    if "worth" in luck and rows and "luck:Worth" in rows[0]:
        luck = luck["worth"]
    digest = results_digest(folder)
    if digest and digest in {lab["results"] for lab in luck["labs"]}:
        sys.exit(f"{folder}: the luck weights were fitted on this lab; fit them without it")
    if rows and not any(column.startswith("luck:") for column in rows[0]):
        sys.exit(f"{folder}: team-games.csv has no luck columns; rebuild it with report.py --luck, or judge it with --plain")
    games = collections.defaultdict(list)
    for row in rows:
        games[row["game"]].append(row)
    for pair in games.values():
        own = [sum(w * float(row.get("luck:" + kind) or 0) for kind, w in luck["weights"].items()) for row in pair]
        for row, mine in zip(pair, own):
            row["points"] = float(row["points"]) - (2 * mine - sum(own))


class Scorer:
    """Every group resamples the same block draws, so a group's interval matches a fresh reseed."""

    @classmethod
    def read(cls, folders, game_types=None, luck=None):
        rows, recorded = [], True
        for index, folder in enumerate(folders):
            found, known = read_folder(folder, (game_types or {}).get(folder))
            if luck:
                subtract_luck(folder, found, luck)
            recorded = recorded and known
            for row in found:
                row["blk"] = f"{index}/{row['block']}"
            rows += found
        return cls(rows, recorded)

    def __init__(self, rows, recorded):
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


def replicated(buckets, replications, luck):
    for row in buckets:
        folders = replications.get(row["id"])
        if not row["flagged"] or not folders:
            row["replication"] = None
            continue
        score = Scorer.read(folders, luck=luck).estimate(in_bucket(row["id"]))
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


def block_changes(scorer, select):
    changes = []
    for pc, n1, pf, n2 in scorer.tally(select).values():
        if n1 and n2:
            changes.append(.5 * (pc / n1 - pf / n2))
    return changes


def played_pairs(folders, scorer):
    """Each folder's played pairs, from its manifest's job list, so a pair the report excluded still counts."""
    played = collections.defaultdict(set)
    for r in scorer.rows:
        folder, block = r["blk"].split("/", 1)
        played[folder].add(block)
    for index, folder in enumerate(folders):
        manifest = folder / "manifest.json"
        jobs = json.loads(manifest.read_text()).get("jobs") if manifest.exists() else None
        if jobs:
            played[str(index)] = {job["id"].rsplit("-", 1)[0] for job in jobs}
    return played


def first_pairs(played, pairs):
    """Whether a row lies in the first `pairs` played pairs of its folder, in look order."""
    early = {f"{folder}/{block}" for folder, names in played.items() for block in look_order(names)[:pairs]}
    return lambda r: r["blk"] in early


def stopping(scorer, played, pairs=None):
    """Look every LOOK_EVERY pairs of each game type and stop once the full run's sign is clear.

    Pairs come in look order, which keep.py writes as shard.mjs keep files, because schedule order runs one group of
    rosters first and its early pairs are not a fair sample.
    `pairs` is the full run's pairs per game type, for a lab still playing; by default it is the pairs in the reports.
    No look before STOP_MIN_BLOCKS pairs in all, because a standard error from fewer pairs is too rough.
    With a flat prior, the full run's pooled change given the first t of it is normal around the current change,
    with spread se * sqrt(1 - t), where se is the current change's standard error."""
    present = {folder: len(names) for folder, names in played.items()}
    planned = {folder: max(pairs or 0, count) for folder, count in present.items()}
    total = sum(planned.values())
    looks = []
    for look in range(LOOK_EVERY, max(planned.values()), LOOK_EVERY):
        if any(present[folder] < min(look, planned[folder]) for folder in present):
            break
        changes = block_changes(scorer, first_pairs(played, look))
        if len(changes) < STOP_MIN_BLOCKS:
            continue
        mean = sum(changes) / len(changes)
        se = math.sqrt(sum((c - mean) ** 2 for c in changes) / (len(changes) - 1) / len(changes))
        spread = se * math.sqrt(1 - len(changes) / total)
        chance = .5 * (1 + math.erf(mean / spread / math.sqrt(2))) if spread else .5 + .5 * ((mean > 0) - (mean < 0))
        looks.append({"pairs": look, "blocks": len(changes), "change": mean, "chanceAtOrAboveZero": chance})
        if not STOP_AT[0] <= chance <= STOP_AT[1]:
            break
    last = looks[-1] if looks else None
    stopped = last is not None and not STOP_AT[0] <= last["chanceAtOrAboveZero"] <= STOP_AT[1]
    played_at_stop = sum(min(last["pairs"], count) for count in present.values()) if stopped else None
    return {"stopped": stopped, "pairs": last["pairs"] if stopped else None,
            "blocksPlayed": played_at_stop if stopped else sum(present.values()), "blocks": total,
            "complete": sum(present.values()) == total,
            "notBelowZero": last["chanceAtOrAboveZero"] > .5 if stopped else None, "looks": looks}


def headline(scorer):
    pooled = {"games": len({r["blk"].split("/")[0] + r["game"] for r in scorer.rows}),
              **scorer.estimate(lambda r: True, .5)}
    game_types = [{"gameType": t, "games": len({r["game"] for r in scorer.rows if r["game_type"] == t}),
                   **scorer.estimate(lambda r, t=t: r["game_type"] == t, .5)}
                  for t in dict.fromkeys(r["game_type"] for r in scorer.rows)]
    return pooled, game_types


def plain_line(folders, game_types, keep):
    scorer = Scorer.read(folders, game_types)
    pooled, types = headline(Scorer([r for r in scorer.rows if keep(r)], scorer.recorded))
    return {"pooled": pooled, "gameTypes": types}


def score(folders, replications=None, focus=None, game_types=None, luck=None, stop=False, pairs=None):
    """With `stop`, every line reads the pairs a lab plays under the stopping rule, so a replay judges as a live lab."""
    scorer = Scorer.read(folders, game_types, luck)
    played = played_pairs(folders, scorer)
    stopped = stopping(scorer, played, pairs) if stop else None
    keep = first_pairs(played, stopped["pairs"]) if stopped and stopped["stopped"] else lambda r: True
    scorer = Scorer([r for r in scorer.rows if keep(r)], scorer.recorded)
    plain = plain_line(folders, game_types, keep) if luck else None
    pooled, types = headline(scorer)
    buckets = bucket_rows(scorer) if scorer.recorded else []
    replicated(buckets, replications or {}, luck)
    rosters = [{"roster": ro, **scorer.estimate(lambda r, ro=ro: r["roster"] == ro)}
               for ro in sorted({r["roster"] for r in scorer.rows}) if not focus or ro in focus]
    state, reasons = verdict(pooled, types, buckets)
    return {"pooled": pooled, "gameTypes": types, "buckets": buckets, "featuresRecorded": scorer.recorded,
            "rosters": rosters, "verdict": state, "reasons": reasons, "luck": bool(luck), "plain": plain,
            "stop": stopped}


def span(e, unit=100, digits=1):
    return f"change={unit * e['change']:+.{digits}f} [{unit * e['low']:+.{digits}f}, {unit * e['high']:+.{digits}f}]"


def headline_text(pooled, game_types, prefix, note):
    lines = [f"{prefix}pooled games={pooled['games']} {span(pooled, digits=2)} ({note})"]
    lines += [f"{prefix + g['gameType']:22s} games={g['games']:4d} {span(g, digits=2)}" for g in game_types]
    return lines


def text(result):
    adjusted = ", net of luck" if result["luck"] else ""
    lines = headline_text(result["pooled"], result["gameTypes"], "",
                          f"points share, half of cand-minus-frozen{adjusted}")
    if result["plain"]:
        lines += headline_text(result["plain"]["pooled"], result["plain"]["gameTypes"], "plain ",
                               "before luck comes off, not judged")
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
    if result["stop"]:
        lines.append(stop_text(result["stop"]))
    types = ",".join(g["gameType"] for g in result["gameTypes"])
    for b in result["buckets"]:
        if b["flagged"] and not b["replication"]:
            lines.append(f"replicate {b['id']} in {types}: run.ts --rosters \"{','.join(b['rosters'])}\""
                         f" then --replication {b['id']}=<report>")
    return "\n".join(lines)


def stop_text(stop):
    last = stop["looks"][-1]["chanceAtOrAboveZero"] if stop["looks"] else None
    if stop["stopped"]:
        sign = "not below zero" if stop["notBelowZero"] else "below zero"
        saved = 1 - stop["blocksPlayed"] / stop["blocks"]
        return (f"stopping rule: stops after {stop['pairs']} pairs per game type ({stop['blocksPlayed']} of"
                f" {stop['blocks']}, {100 * saved:.0f}% of games saved), P(full run >= 0) = {last:.3f}, so {sign};"
                " every line above reads those pairs")
    if not stop["complete"]:
        chance = f", P(full run >= 0) = {last:.3f}" if last is not None else ""
        return f"stopping rule: play on; {stop['blocksPlayed']} of {stop['blocks']} pairs played, sign not clear{chance}"
    return f"stopping rule: no stop; all {stop['blocks']} pairs played"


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
    parser.add_argument("--luck", nargs="?", const=WEIGHTS, default=WEIGHTS, type=Path,
                        help="judge net of dice luck, with weights from this file (default luck-weights.json)")
    parser.add_argument("--plain", action="store_true",
                        help="judge on the plain line, for a report saved before games recorded their luck")
    parser.add_argument("--stop", action="store_true",
                        help=f"apply the stopping rule, a look every {LOOK_EVERY} pairs in keep.py's order:"
                             " every line reads the pairs played up to its stop")
    parser.add_argument("--pairs", type=int,
                        help="with --stop, the full run's pairs per game type while a lab is still playing")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    replications = collections.defaultdict(list)
    for bucket, folder in args.replication:
        replications[bucket].append(folder)
    luck = None if args.plain else read_luck(args.luck)
    result = score(args.reports, replications, args.focus.split(",") if args.focus else None, dict(args.game_type),
                   luck, args.stop, args.pairs)
    print(json.dumps(result) if args.json else text(result))
