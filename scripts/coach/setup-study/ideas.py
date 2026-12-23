import sys

import numpy as np

from fit import UNRELIABLE, features, games


def shape(players):
    out = {}
    stats = [(p, *p["traits"], set(p["skills"])) for p in players]
    backs = np.array([p["back"] for p in players], float)
    lanes = np.array([p["lane"] for p in players], float)
    ma = np.array([s[1] for s in stats], float)
    st = np.array([s[2] for s in stats], float)
    ag = np.array([s[3] for s in stats], float)
    out["squares back, all"] = backs.sum()
    out["strong x back"] = ((st - st.mean()) * backs).sum()
    out["ST5+ x back"] = ((st >= 5) * backs).sum()
    out["slow x back"] = ((ma.mean() - ma) * backs).sum()
    out["ST5+ off centre"] = ((st >= 5) * (abs(lanes) > 1)).sum()
    out["line count"] = (backs == 0).sum()
    out["lane spread"] = lanes.std()
    out["touchline"] = (abs(lanes) == 5).sum()
    out["wide zone"] = (abs(lanes) >= 4).sum()
    out["neighbours"] = sum(
        max(abs(backs[i] - backs[j]), abs(lanes[i] - lanes[j])) == 1
        for i in range(len(players)) for j in range(i)
    )
    out["safety 3+ back"] = float((backs >= 3).any())
    out["players 5+ back"] = (backs >= 5).sum()
    hands = np.array([
        3 * ("Sure Hands" in s[6]) + 2 * ("Catch" in s[6]) + 2 * ("Extra Arms" in s[6])
        + 2 * (7 - s[3]) + s[1] - 20 * ("No Ball" in s[6]) - 8 * bool(s[6] & UNRELIABLE)
        for s in stats
    ])
    best = hands.argmax()
    out["best hands on line"] = float(backs[best] == 0)
    out["best hands 2-4 back"] = float(2 <= backs[best] <= 4)
    out["best hands x back"] = backs[best]
    out["best hands off centre"] = abs(lanes[best])
    out["agile x back"] = ((ag.mean() - ag) * backs).sum()
    out["lopsided"] = abs(lanes.mean())
    return out


data = {True: [], False: []}
for game in games(sys.argv[1]):
    for kick, receive in zip(game["drives"][::2], game["drives"][1::2]):
        if not kick["kicking"] or receive["kicking"]:
            continue
        turn = max(kick["turn"], receive["turn"])
        for own, rival in ((kick, receive), (receive, kick)):
            if len(own["players"]) < 7:
                continue
            base = {k: v for k, v in features(own).items() if k.startswith("team:")}
            base |= {f"rival {k}": v for k, v in features(rival).items() if k.startswith("team:")}
            base["rival players"] = len(rival["players"]) - 7
            base |= {f"clock{t}": float(turn == t) for t in range(1, 7)}
            ideas = shape(own["players"])
            data[own["kicking"]].append((base, ideas, own["result"], turn))

for kicking, rows in data.items():
    controls = sorted({k for b, *_ in rows for k in b})
    ideas = sorted({k for _, i, *_ in rows for k in i})
    x = np.array([[b.get(k, 0.0) for k in controls] + [1.0] for b, *_ in rows])
    y = np.array([r[2] for r in rows], float)
    hat = np.linalg.pinv(x)
    clean = lambda v: v - x @ (hat @ v)
    residual = clean(y)
    print(f"\n{'KICK' if kicking else 'RECEIVE'} {len(y)}; explained by teams and clock {1 - residual.var() / y.var():.3f}")
    for name in ideas:
        v = np.array([i.get(name, 0.0) for _, i, *_ in rows])
        e = clean(v)
        b = (e @ residual) / (e @ e)
        se = np.sqrt((residual - b * e).var() / (e @ e))
        print(f"  {name:24s} {b:+.4f} per unit, one sd {b * e.std():+.4f}, z {b / se:+.1f}")
