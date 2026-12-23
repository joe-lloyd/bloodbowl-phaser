import sys
import numpy as np
from fit import features, games

def terms(players, kicking):
    ma = np.array([p["traits"][0] for p in players], float); st = np.array([p["traits"][1] for p in players], float)
    ag = np.array([p["traits"][2] for p in players], float)
    b = np.array([p["back"] for p in players], float); l = np.array([p["lane"] for p in players], float)
    big = st >= 5
    n = sum(max(abs(b[i]-b[j]), abs(l[i]-l[j])) == 1 for i in range(len(b)) for j in range(i))
    out = {"back": b.sum(), "big x back": (big*b).sum(), "slow x back": ((6-ma)*b).sum(), "agile x back": ((3-ag)*b).sum(),
           "big off centre": (big*(abs(l) > 1)).sum(), "lopsided": abs(l.mean()), "neighbours": n,
           "wide": (abs(l) >= 4).sum(), "touchline": (abs(l) == 5).sum()}
    return out
data = {True: [], False: []}
for g in games(sys.argv[1]):
    for k, r in zip(g["drives"][::2], g["drives"][1::2]):
        if not k["kicking"] or r["kicking"]: continue
        turn = max(k["turn"], r["turn"])
        for own, riv in ((k, r), (r, k)):
            if len(own["players"]) < 7: continue
            base = {q: v for q, v in features(own).items() if q.startswith("team:")} | {f"r{q}": v for q, v in features(riv).items() if q.startswith("team:")}
            base["rp"] = len(riv["players"]) - 7
            base |= {f"c{q}": float(turn == q) for q in range(1, 7)}
            line = sum(p["back"] == 0 for p in own["players"])
            data[own["kicking"]].append((base, terms(own["players"], own["kicking"]), line, own["result"]))
for kick, rows in data.items():
    cs = sorted({k for b, *_ in rows for k in b})
    x = np.array([[b.get(k, 0.) for k in cs] + [1.] for b, *_ in rows]); y = np.array([r[3] for r in rows], float)
    h = np.linalg.pinv(x); clean = lambda v: v - x @ (h @ v); res = clean(y)
    print("KICK" if kick else "RECEIVE", len(y))
    line = np.array([r[2] for r in rows])
    print("  on the line:", "  ".join(f"{n}: {res[line==n].mean():+.3f}±{1.96*res[line==n].std()/np.sqrt((line==n).sum()):.3f} ({(line==n).sum()})" for n in range(3, 8) if (line==n).sum()))
    names = list(rows[0][1])
    t = np.column_stack([clean(np.array([r[1][n] for r in rows], float)) for n in names])
    inv = np.linalg.inv(t.T @ t); b = inv @ t.T @ res; se = np.sqrt(np.diag(inv)) * res.std()
    for n, c, s in zip(names, b, se): print(f"  {n:15s} {c:+.4f} z {c/s:+.1f}")
