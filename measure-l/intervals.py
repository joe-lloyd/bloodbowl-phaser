import json
import random
import sys
from collections import defaultdict

data = json.load(open(sys.argv[1]))["searches"]
variants = sys.argv[2].split(",")
rng = random.Random(7)


def table(subset, label):
    games = sorted({s["game"] for s in subset})
    by = defaultdict(list)
    for s in subset:
        by[s["game"]].append(s)
    print(f"\n{label}: {len(subset)} searches, {len(games)} games; change against shipped at the same n, 90% interval over games")
    for n in (4, 24):
        base = f"shipped:{n}"
        for v in variants:
            key = f"{v}:{n}"
            def stats(sample):
                rows = [s for g in sample for s in by[g]]
                reg = sum(s["res"][key][1] - s["res"][base][1] for s in rows) / len(rows)
                breg = sum(s["res"][base][1] for s in rows) / len(rows)
                pl = sum(s["res"][key][2] for s in rows) / sum(s["res"][base][2] for s in rows)
                hit = sum(s["res"][key][0][1] - s["res"][base][0][1] for s in rows) / len(rows)
                return reg / breg if breg else 0.0, pl - 1, hit
            point = stats(games)
            boots = [stats([rng.choice(games) for _ in games]) for _ in range(2000)]
            def ci(i):
                xs = sorted(b[i] for b in boots)
                return xs[100], xs[1899]
            r, p, h = point
            print(f"  n={n:2d} {v:8s} regret {r * 100:+6.1f}% [{ci(0)[0] * 100:+6.1f}, {ci(0)[1] * 100:+6.1f}]   playouts {p * 100:+5.1f}% [{ci(1)[0] * 100:+5.1f}, {ci(1)[1] * 100:+5.1f}]   within 0.01 {h * 100:+5.2f} pts [{ci(2)[0] * 100:+5.2f}, {ci(2)[1] * 100:+5.2f}]")


table(data, "all")
for gt in sorted({s["gameType"] for s in data}):
    table([s for s in data if s["gameType"] == gt], gt)
for g in ["declare:dice", "answer:block-dice", "answer:push-direction", "answer:follow-up", "other"]:
    table([s for s in data if s["group"] == g], g)

GRID = [2, 3, 4, 6, 8, 12, 16, 24, 32]


def playouts_to_match(rows, v, ref_n):
    target = sum(s["res"][f"shipped:{ref_n}"][1] for s in rows) / len(rows)
    curve = [(sum(s["res"][f"{v}:{n}"][2] for s in rows) / len(rows), sum(s["res"][f"{v}:{n}"][1] for s in rows) / len(rows)) for n in GRID]
    for (p0, r0), (p1, r1) in zip(curve, curve[1:]):
        if r1 <= target <= r0 or r1 <= target and r0 <= target and p0 == curve[0][0]:
            if r0 <= target:
                return p0
            return p0 + (p1 - p0) * (r0 - target) / (r0 - r1) if r0 != r1 else p1
    return float("inf")


print("\nplayouts per search for the regret of the shipped search at 4 and at 24 samples, 90% interval over games")
games = sorted({s["game"] for s in data})
by = defaultdict(list)
for s in data:
    by[s["game"]].append(s)
for ref in (4, 24):
    for v in ["shipped"] + variants:
        def stat(sample):
            rows = [s for g in sample for s in by[g]]
            mine = playouts_to_match(rows, v, ref)
            base = sum(s["res"][f"shipped:{ref}"][2] for s in rows) / len(rows)
            return mine / base - 1
        point = stat(games)
        boots = sorted(stat([rng.choice(games) for _ in games]) for _ in range(1000))
        print(f"  shipped at {ref:2d}: {v:8s} playouts {point * 100:+6.1f}% [{boots[50] * 100:+6.1f}, {boots[949] * 100:+6.1f}]")
