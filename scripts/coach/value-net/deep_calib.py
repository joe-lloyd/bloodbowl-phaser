"""Summarise deepCalib.mts runs and pick the settings nearest a deep set-up target.

    python3 -B deep_calib.py <calib dir> [--target 44] [--pick 2]
Prints one line per setting and game type, per 100 team-matches, and writes picks.txt
with the deepThreat values of the --pick settings whose pooled deep set-ups are nearest --target.
"""

import argparse
import glob
import json
import os
from collections import defaultdict

TYPES = ("sevens", "street-bowl", "gutter-bowl", "beach-bowl")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("dir")
    p.add_argument("--target", type=float, default=44)
    p.add_argument("--pick", type=int, default=2)
    a = p.parse_args()
    cells = defaultdict(lambda: defaultdict(float))
    for path in glob.glob(os.path.join(a.dir, "*.jsonl")):
        for line in open(path):
            if not line.strip():
                continue
            r = json.loads(line)
            for key in (r["gameType"], "pooled"):
                c = cells[(r["label"], key)]
                c["tm"] += 1
                for m in ("deep", "passes", "passTd", "td", "covMates", "heldEnds", "lost"):
                    c[m] += r[m]
    labels = sorted({label for label, _ in cells}, key=lambda s: (s != "main", s))
    print("setting      type          TM | deep  passes passTD   TD | mates beside carrier per held turn end | ball lost on their turn per 100 held ends")
    for label in labels:
        for key in (*TYPES, "pooled"):
            c = cells.get((label, key))
            if not c or not c["tm"]:
                continue
            per = lambda m: 100 * c[m] / c["tm"]
            mates = c["covMates"] / c["heldEnds"] if c["heldEnds"] else float("nan")
            lost = 100 * c["lost"] / c["heldEnds"] if c["heldEnds"] else float("nan")
            print(f"{label:12s} {key:12s} {int(c['tm']):4d} | {per('deep'):5.1f} {per('passes'):6.1f} {per('passTd'):5.1f} {per('td'):5.1f} | {mates:5.2f} | {lost:5.1f}")
    heads = [l for l in labels if l != "main"]
    near = sorted(heads, key=lambda l: abs(100 * cells[(l, "pooled")]["deep"] / cells[(l, "pooled")]["tm"] - a.target))[: a.pick]
    with open(os.path.join(a.dir, "picks.txt"), "w") as fh:
        fh.write("\n".join(l.removeprefix("deep-") for l in near) + "\n")
    print("picks nearest", a.target, ":", ", ".join(near))


main()
