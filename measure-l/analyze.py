import glob
import json
import math
import sys
from collections import defaultdict

import numpy as np

DICE_KINDS = {"block", "blitz", "multiple-block", "foul", "gaze", "pass", "handoff",
              "throw-teammate", "punt", "ball-and-chain", "fumblerooski", "bomb", "replacement"}
GROUPS = ["declare:dice", "answer:block-dice", "answer:push-direction", "answer:follow-up", "other"]
GRID = [2, 3, 4, 6, 8, 12, 16, 24, 32]
PROBE = 2


def group(s):
    if s["kind"] == "answer":
        g = "answer:" + (s["pending"] or "?")
        return g if g in GROUPS else "other"
    meta = [m for m in s["meta"] if m]
    if meta and all(len(m["rolls"]) == 0 and m["kind"] not in DICE_KINDS for m in meta):
        return "other"
    return "declare:dice"


def load(dirs):
    out = []
    for d in dirs:
        for f in sorted(glob.glob(f"{d}/*-*.jsonl")):
            for line in open(f):
                s = json.loads(line)
                s["group"] = group(s)
                out.append(s)
    return out


def features(s, keys, first):
    k, S = len(s["options"]), s["S"]
    X = np.zeros((k, S, len(keys)))
    for o, opt in enumerate(s["options"]):
        for j in range(S):
            for key, v in opt["luck"][j].items():
                if key in keys:
                    X[o, j, keys[key]] += v
            if first:
                f = opt["first"][j] or {}
                for key, v in f.items():
                    fk = "f|" + key
                    if fk in keys:
                        X[o, j, keys[fk]] += v
    return X


def key_index(searches, first):
    names = set()
    for s in searches:
        for opt in s["options"]:
            for d in opt["luck"]:
                names.update(d)
            if first:
                for d in opt["first"]:
                    names.update("f|" + k for k in (d or {}))
    return {k: i for i, k in enumerate(sorted(names))}


def prepare(searches, first):
    keys = key_index(searches, first)
    for s in searches:
        s["Y"] = np.array([o["scores"] for o in s["options"]])
        s["X"] = features(s, keys, first)
        s["u0"] = np.array(s["u0"])
    return keys


def bias_table(searches, keys):
    rows = []
    for name, i in keys.items():
        if name.startswith("f|"):
            continue
        vals = np.concatenate([s["X"][:, :, i].mean(axis=0) for s in searches])
        nz = np.concatenate([s["X"][:, :, i].ravel() for s in searches])
        nz = nz[nz != 0]
        if len(nz) < 30:
            continue
        m, se = vals.mean(), vals.std() / math.sqrt(len(vals))
        rows.append((name, len(nz), m, se, m / se if se > 0 else 0.0))
    return sorted(rows, key=lambda r: -abs(r[4]))


def centered(s, mode):
    if mode == "own":
        return s["Y"] - s["Y"].mean(axis=1, keepdims=True), s["X"] - s["X"].mean(axis=1, keepdims=True)
    dy = s["Y"][1:] - s["Y"][0:1]
    dx = s["X"][1:] - s["X"][0:1]
    return dy - dy.mean(axis=1, keepdims=True), dx - dx.mean(axis=1, keepdims=True)


def fit(searches, keys, ridge, mode, keep):
    F = len(keys)
    A = np.zeros((F, F))
    b = np.zeros(F)
    for s in searches:
        Y, X = centered(s, mode)
        Xf = X.reshape(-1, F) * keep
        A += Xf.T @ Xf
        b += Xf.T @ Y.ravel()
    return np.linalg.solve(A + ridge * np.eye(F), b) * keep


CORE = {"Dodge", "Rush", "Pickup", "Catch", "Pass", "Jump", "Secure the Ball", "Interception", "Landing", "Steady Footing"}


def crossfit(searches, keys, ridge, drop, mode, name, only=None):
    keep = np.array([0.0 if k in drop or (only is not None and k.split("|", 1)[1] not in only) else 1.0 for k in keys])
    games = sorted({s["game"] for s in searches})
    fold = {g: i % 2 for i, g in enumerate(games)}
    betas = []
    for f in (0, 1):
        beta = fit([s for s in searches if fold[s["game"]] != f], keys, ridge, mode, keep)
        betas.append(beta)
        for s in searches:
            if fold[s["game"]] == f:
                s[name] = s["Y"] - s["X"] @ beta
    return betas


def pair_variances(s, m):
    out = []
    Y, u = s["Y"], s["u0"]
    strata = np.minimum((u * m).astype(int), m - 1)
    for o in range(1, len(Y)):
        for name, V in (("raw", Y), ("luck", s["A"]), ("luckd", s["D"]), ("luckc", s["C"])):
            d = V[o] - V[0]
            total = d.var(ddof=1)
            within = np.mean([d[strata == i].var(ddof=1) for i in range(m) if (strata == i).sum() > 1])
            out.append((name, o, total, within))
    return out


class Seeds:
    def __init__(self, rng, u0, stratified):
        self.u0, self.stratified = u0, stratified
        self.perm = rng.permutation(len(u0))
        self.free = np.ones(len(u0), bool)
        self.fallback = 0

    def take(self, m):
        order = self.perm[self.free[self.perm]]
        if not self.stratified:
            idx = order[:m]
        else:
            strata = np.minimum((self.u0[order] * m).astype(int), m - 1)
            found, first = np.unique(strata, return_index=True)
            idx = order[first]
            missing = m - len(found)
            if missing:
                self.fallback += missing
                rest = np.delete(order, first)
                idx = np.concatenate([idx, rest[:missing]])
        self.free[idx] = False
        return idx


def shipped(V, n, seeds, T):
    k = len(V)
    total = np.zeros(k)
    count = np.zeros(k)
    used = 0

    def play(alive, m):
        nonlocal used
        if m == 0:
            return None
        idx = seeds.take(m)
        for o in alive:
            total[o] += V[o, idx].sum()
            count[o] += m
        used += m * len(alive)
        return idx

    def mean(o):
        return total[o] / count[o] if count[o] else -math.inf

    alive = list(range(k))
    probe = min(PROBE, n)
    idx = play(alive, probe)
    raw = T[:, idx]
    if np.all(raw == raw[0:1, :]):
        return 0, used
    rnd = 0
    while len(alive) > 1:
        play(alive, n - probe if rnd == 0 else 2 * n)
        top = sorted(alive, key=mean, reverse=True)[: max(1, len(alive) >> 1)]
        alive = [o for o in top if mean(o) > mean(0)] + [0]
        if len(alive) == 2 and rnd > 0:
            break
        rnd += 1
    best = max(alive, key=mean)
    return (best if mean(best) > mean(0) else 0), used


VARIANTS = {"shipped": ("Y", False, "Y"), "luck": ("A", False, "A"), "luckr": ("A", False, "Y"), "luckd": ("D", False, "D"), "luckc": ("C", False, "C"), "even": ("Y", True, "Y"), "both": ("A", True, "A"), "bothr": ("A", True, "Y"), "bothd": ("D", True, "D"), "bothc": ("C", True, "C")}


def trials(s, variant, n, reps, rng, margins):
    key, strat, tie = VARIANTS[variant]
    V, A, T = s[key], s["Y"], s[tie]
    total = A.sum(axis=1)
    hit = np.zeros(len(margins))
    regret = 0.0
    used_sum = 0
    fallback = 0
    for _ in range(reps):
        seeds = Seeds(rng, s["u0"], strat)
        pick, used = shipped(V, n, seeds, T)
        rest = ~seeds.free
        truth = (total - A[:, rest].sum(axis=1)) / (~rest).sum()
        r = truth.max() - truth[pick]
        regret += r
        hit += np.array([r <= m for m in margins])
        used_sum += used
        fallback += seeds.fallback
    return hit / reps, regret / reps, used_sum / reps, fallback / reps


def samples_to_match(curve, target):
    prev = None
    for n, q in curve:
        if q >= target:
            if prev is None:
                return float(n)
            pn, pq = prev
            return pn + (n - pn) * (target - pq) / (q - pq) if q > pq else float(n)
        prev = (n, q)
    return math.inf


def main():
    args = sys.argv[1:]
    reps = int(args[0])
    out = args[1]
    dirs = args[2:]
    searches = load(dirs)
    searches = [s for s in searches if len(s["options"]) > 1]
    lines = []
    say = lambda *a: lines.append(" ".join(str(x) for x in a))
    say(f"searches {len(searches)} games {len({s['game'] for s in searches})}")
    for gt in sorted({s["gameType"] for s in searches}):
        say(f"  {gt:12s} {sum(1 for s in searches if s['gameType'] == gt)}")
    for g in GROUPS:
        say(f"  {g:24s} {sum(1 for s in searches if s['group'] == g)}")
    ms = sum(sum(o["ms"] for o in s["options"]) for s in searches)
    po = sum(len(o["scores"]) for s in searches for o in s["options"])
    say(f"playouts {po}, mean {ms / po:.1f} ms each")

    keys = prepare(searches, first=False)
    bias = bias_table(searches, keys)
    say("\nluck terms with a mean that is not zero (|z| > 3), per playout")
    biased = [r for r in bias if abs(r[4]) > 3]
    for name, nz, m, se, z in biased:
        say(f"  {name:32s} playouts with it {nz:7d}  mean {m:+.4f} se {se:.4f} z {z:+.1f}")
    if not biased:
        say("  none")
    drop = [r[0] for r in biased]
    betas = crossfit(searches, keys, 10.0, drop, "own", "A")
    betad = crossfit(searches, keys, 10.0, drop, "diff", "D")
    crossfit(searches, keys, 100.0, drop, "diff", "C", CORE)
    firsts = defaultdict(lambda: defaultdict(int))
    for s in searches:
        for opt in s["options"]:
            for f in opt["first"]:
                name = "none" if not f else sorted(f)[0]
                firsts[s["group"]][name] += 1
    say("\nwhat the first booked roll of a playout is, by group (top 6, share of playouts)")
    for g in GROUPS:
        tot = sum(firsts[g].values())
        if tot:
            top = sorted(firsts[g].items(), key=lambda kv: -kv[1])[:6]
            say(f"  {g:24s} " + ", ".join(f"{k} {v / tot * 100:.0f}%" for k, v in top))
    sds = [np.std(s["Y"][o] - s["Y"][0], ddof=1) for s in searches for o in range(1, len(s["Y"]))]
    say(f"sd of a paired raw difference per seed: quantiles 25/50/75 {np.round(np.quantile(sds, [.25, .5, .75]), 4).tolist()}")
    say("\nweights per roll, own fit fold 0 and 1, difference fit fold 0 and 1 (largest 25 by size)")
    order = sorted(keys, key=lambda k: -abs(betas[0][keys[k]] + betas[1][keys[k]]))[:25]
    for k in order:
        say(f"  {k:32s} {betas[0][keys[k]]:+.4f} {betas[1][keys[k]]:+.4f}   {betad[0][keys[k]]:+.4f} {betad[1][keys[k]]:+.4f}")
    say("\nvariance of one option's score per seed, mean ratio to raw: own fit, difference fit")
    own = [s["A"][o].var(ddof=1) / s["Y"][o].var(ddof=1) for s in searches for o in range(len(s["Y"])) if s["Y"][o].var() > 1e-9]
    dif = [s["D"][o].var(ddof=1) / s["Y"][o].var(ddof=1) for s in searches for o in range(len(s["Y"])) if s["Y"][o].var() > 1e-9]
    say(f"  own {np.mean(own):.3f} [{np.median(own):.3f}]  diff {np.mean(dif):.3f} [{np.median(dif):.3f}]")

    say("\nvariance of an option's score minus the planner pick's, per seed: median ratio to raw")
    for m in (4, 24):
        by = defaultdict(list)
        for s in searches:
            pv = pair_variances(s, m)
            raw = {o: t for name, o, t, w in pv if name == "raw"}
            for name, o, t, w in pv:
                if raw[o] > 1e-9:
                    by[(s["group"], name, "total")].append(t / raw[o])
                    by[(s["group"], name, "within")].append(w / raw[o])
                    by[("all", name, "total")].append(t / raw[o])
                    by[("all", name, "within")].append(w / raw[o])
        say(f"  strata {m}: group, luck/raw, luckd/raw, even/raw, both/raw, bothd/raw (mean of ratios; median in brackets)")
        for g in ["all"] + GROUPS:
            if not by.get((g, "raw", "total")):
                continue
            f = lambda key: f"{np.mean(by[key]):.3f} [{np.median(by[key]):.3f}]"
            say(f"    {g:24s} n={len(by[(g, 'raw', 'total')]):4d}  luck {f((g, 'luck', 'total'))}  luckd {f((g, 'luckd', 'total'))}  luckc {f((g, 'luckc', 'total'))}  even {f((g, 'raw', 'within'))}  both {f((g, 'luck', 'within'))}  bothd {f((g, 'luckd', 'within'))}")

    gaps = []
    for s in searches:
        t = np.sort(s["Y"].mean(axis=1))[::-1]
        gaps.append(t[0] - t[1])
    gaps = np.array(gaps)
    say(f"\ngap between best and second option (plain mean, all seeds): quantiles 10/25/50/75/90 {np.round(np.quantile(gaps, [.1, .25, .5, .75, .9]), 4).tolist()}")
    margins = [0.005, 0.01, 0.02]
    rng = np.random.default_rng(12345)
    results = {}
    for s in searches:
        for v in VARIANTS:
            for n in GRID:
                results[(id(s), v, n)] = trials(s, v, n, reps, rng, margins)
    json.dump({"searches": [{"game": s["game"], "gameType": s["gameType"], "group": s["group"], "search": s["search"], "k": len(s["options"]),
                             "res": {f"{v}:{n}": [list(results[(id(s), v, n)][0]), results[(id(s), v, n)][1], results[(id(s), v, n)][2], results[(id(s), v, n)][3]] for v in VARIANTS for n in GRID}} for s in searches]},
              open(f"{out}/trials.json", "w"))

    def table(subset, label):
        if not subset:
            return
        say(f"\n{label}: {len(subset)} searches")
        say(f"  {'variant':8s} " + " ".join(f"{('n=' + str(n)):>15s}" for n in GRID))
        curves = {}
        for v in VARIANTS:
            row = []
            curve = []
            for n in GRID:
                q = np.mean([results[(id(s), v, n)][0][1] for s in subset])
                p = np.mean([results[(id(s), v, n)][2] for s in subset])
                row.append(f"{q * 100:5.1f}% {p:6.1f}pl")
                curve.append((n, q))
            curves[v] = curve
            say(f"  {v:8s} " + " ".join(f"{c:>15s}" for c in row))
        target = dict(curves["shipped"])[24]
        ship_pl = np.mean([results[(id(s), "shipped", 24)][2] for s in subset])
        reg_target = np.mean([results[(id(s), "shipped", 24)][1] for s in subset])
        for v in VARIANTS:
            need = samples_to_match(curves[v], target)
            regs = [(n, -np.mean([results[(id(s), v, n)][1] for s in subset])) for n in GRID]
            need_r = samples_to_match(regs, -reg_target)
            say(f"  {v:8s} samples to match shipped at 24: by share within 0.01 ({target * 100:.1f}%) {need:.1f}; by mean regret ({reg_target:.4f}) {need_r:.1f}")
        for v in VARIANTS:
            reg = [np.mean([results[(id(s), v, n)][1] for s in subset]) for n in (4, 24)]
            within = [np.mean([results[(id(s), v, n)][0][m] for s in subset]) for m in (0, 2) for n in (4, 24)]
            say(f"  {v:8s} mean regret n=4 {reg[0]:.4f} n=24 {reg[1]:.4f}; within 0.005 n=4 {within[0]*100:.1f}% n=24 {within[1]*100:.1f}%; within 0.02 n=4 {within[2]*100:.1f}% n=24 {within[3]*100:.1f}%")
        say(f"  shipped at 24 plays {ship_pl:.1f} playouts per search")

    table(searches, "all searches")
    for gt in sorted({s["gameType"] for s in searches}):
        table([s for s in searches if s["gameType"] == gt], gt)
    for g in GROUPS:
        table([s for s in searches if s["group"] == g], g)
    fb = np.mean([results[(id(s), v, n)][3] for s in searches for v in ("even", "both", "bothd", "bothc") for n in GRID])
    say(f"\nstratified draws that found no free seed in their stratum, per search: {fb:.3f}")
    open(f"{out}/report.txt", "w").write("\n".join(lines) + "\n")
    print("\n".join(lines))


main()
