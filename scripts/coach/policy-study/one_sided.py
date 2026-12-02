"""Score a one-sided Hard pilot. Python standard library only.

    python3 one_sided.py CANDIDATE_REPORT=FROZEN_REPORT ...

Each argument pairs two report folders of one game type. In the candidate arm the candidate's code plays Hard
against the frozen planner. In the frozen arm the frozen code plays Hard against the same planner on the same games.
The change is the candidate arm's points share minus the frozen arm's, over the same blocks, with score.py's
resampling.

This is a screen. It measures strength against the planner, not against Hard, and its seeds come from the frozen
revision, so every candidate against that revision reuses them. It never gives a ship verdict: it says stop when the
pooled change is below the pilot's -1.0 points and otherwise sends the candidate to the head-to-head lab.
"""
import argparse
import csv
import json
import sys
from pathlib import Path

from score import Scorer, one_sided, span

STOP = -0.01
SCREEN = ("A one-sided pilot plays Hard against the planner on reused seeds, so it is a screen with no ship verdict. "
          "Judge a change by the head-to-head Hard lab on fresh seeds.")


def arm(folder):
    manifest = json.loads((folder / "manifest.json").read_text())
    if not one_sided(manifest):
        sys.exit(f"{folder} is not a one-sided arm: its candidate must play Hard against a frozen coach that is not Hard")
    with (folder / "team-games.csv").open() as source:
        rows = [row for row in csv.DictReader(source) if row["policy"] == "candidate"]
    return manifest, rows


def games_of(manifest):
    return [(job["id"], job["seed"], job["variantIds"]) for job in manifest["jobs"]]


def check(candidate, frozen):
    if games_of(candidate) != games_of(frozen):
        return "the arms play different games"
    if (candidate["opponent"], candidate["baselineDigest"]) != (frozen["opponent"], frozen["baselineDigest"]):
        return "the arms face different frozen coaches"
    if frozen["revision"] != frozen["baselineRevision"]:
        return "the frozen arm must play its own revision's Hard"
    return None


def paired_rows(index, candidate_folder, frozen_folder):
    candidate, candidate_rows = arm(candidate_folder)
    frozen, frozen_rows = arm(frozen_folder)
    problem = check(candidate, frozen)
    if problem:
        sys.exit(f"{candidate_folder} and {frozen_folder}: {problem}")
    for policy, rows in (("candidate", candidate_rows), ("frozen", frozen_rows)):
        for row in rows:
            row.update(policy=policy, blk=f"{index}/{row['block']}", game_type=candidate["gameType"])
    return candidate_rows + frozen_rows


def score(pairs):
    rows = [row for index, (c, f) in enumerate(pairs) for row in paired_rows(index, c, f)]
    scorer = Scorer(rows)
    pooled = {"games": len({(r["blk"], r["game"]) for r in rows if r["policy"] == "candidate"}),
              **scorer.estimate(lambda r: True)}
    game_types = [{"gameType": t, **scorer.estimate(lambda r, t=t: r["game_type"] == t)}
                  for t in dict.fromkeys(r["game_type"] for r in rows)]
    screen = "stop" if pooled["change"] < STOP else "continue"
    return {"pooled": pooled, "gameTypes": game_types, "screen": screen, "verdict": None, "note": SCREEN}


def text(result):
    p = result["pooled"]
    lines = ["one-sided Hard pilot: candidate Hard minus frozen Hard, each against the frozen planner",
             f"pooled games={p['games']} {span(p, digits=2)} (points share against the planner)"]
    lines += [f"{g['gameType']:22s} teamMatches={g['teamMatches']:4d} {span(g, digits=2)}" for g in result["gameTypes"]]
    action = ("stop: the pooled change is below -1.0" if result["screen"] == "stop"
              else "continue to the head-to-head Hard lab")
    lines += [f"screen: {action}", f"  {result['note']}"]
    return "\n".join(lines)


def pair_arg(value):
    candidate, _, frozen = value.partition("=")
    if not candidate or not frozen:
        raise argparse.ArgumentTypeError(f"expected CANDIDATE_REPORT=FROZEN_REPORT, got {value}")
    return Path(candidate), Path(frozen)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("pairs", type=pair_arg, nargs="+")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    result = score(args.pairs)
    print(json.dumps(result) if args.json else text(result))
