import glob
import json
import sys

import numpy as np

UNRELIABLE = {"Really Stupid", "Bone Head", "Take Root", "Animal Savagery", "Unchannelled Fury"}
HITTING = {"Block", "Wrestle", "Guard", "Mighty Blow", "Claws", "Tackle", "Frenzy", "Stand Firm"}
HANDLING = {"Sure Hands", "Catch", "Extra Arms", "Big Hand", "Dodge"}
DEPTHS = [("line", 0, 0), ("near", 1, 2), ("rear", 3, 99)]


def games(pattern):
    for name in sorted(glob.glob(pattern)):
        with open(name) as lines:
            for line in lines:
                try:
                    yield json.loads(line)
                except json.JSONDecodeError:
                    continue


def traits(player):
    ma, st, ag, _, av = player["traits"]
    held = set(player["skills"])
    return {
        "pace": (ma - 6) / 2,
        "strength": st - 3,
        "agility": 3 - ag,
        "armour": (av - 9) / 2,
        "hitting": len(held & HITTING),
        "handling": len(held & HANDLING),
        "noball": float("No Ball" in held or "No Hands" in held),
        "unreliable": float(bool(held & UNRELIABLE)),
    }


def features(drive):
    out = {}

    def add(name, value):
        out[name] = out.get(name, 0.0) + value

    for player in drive["players"]:
        own = traits(player)
        depth = next(n for n, lo, hi in DEPTHS if lo <= player["back"] <= hi)
        lane = abs(player["lane"])
        width = "centre" if lane <= 1 else "side" if lane <= 3 else "wide"
        for name, value in own.items():
            add(f"team:{name}", value)
            if depth != "near":
                add(f"{depth}:{name}", value)
            if width != "side":
                add(f"{width}:{name}", value)
        if depth != "near":
            add(f"{depth}:one", 1)
        if width != "side":
            add(f"{width}:one", 1)
        if lane == 5:
            add("touchline", 1)
    return out


def table(rows):
    names = sorted({name for row in rows for name in row})
    at = {name: i for i, name in enumerate(names)}
    x = np.zeros((len(rows), len(names)))
    for r, row in enumerate(rows):
        for name, value in row.items():
            x[r, at[name]] = value
    return names, x


def main(pattern):
    data = {True: ([], [], []), False: ([], [], [])}
    findings = 0
    for game in games(pattern):
        findings += len(game["findings"])
        pairs = list(zip(game["drives"][::2], game["drives"][1::2]))
        for kick, receive in pairs:
            if not kick["kicking"] or receive["kicking"]:
                continue
            turns = max(kick["turn"], receive["turn"])
            for drive, rival in ((kick, receive), (receive, kick)):
                if len(drive["players"]) < 7:
                    continue
                row = features(drive)
                for name, value in features(rival).items():
                    if name.startswith("team:"):
                        row[f"rival {name}"] = value
                row["rival players"] = len(rival["players"]) - 7
                for t in range(1, 7):
                    row[f"clock:{t}"] = float(turns == t)
                rows, results, groups = data[drive["kicking"]]
                rows.append(row)
                results.append(drive["result"])
                groups.append(game["i"])
    print("findings", findings)
    for kicking, (rows, results, _) in data.items():
        names, x = table(rows)
        y = np.array(results, float)
        x1 = np.column_stack([x, np.ones(len(y))])
        penalty = np.eye(x1.shape[1]) * 20
        penalty[-1, -1] = 0
        inverse = np.linalg.inv(x1.T @ x1 + penalty)
        beta = inverse @ x1.T @ y
        noise = y - x1 @ beta
        se = np.sqrt(np.diag(inverse) * noise.var())
        print(f"\n{'KICK' if kicking else 'RECEIVE'}: {len(y)} setups, mean {y.mean():+.3f}, sd {y.std():.2f}")
        for name, b, s in sorted(zip(names, beta, se), key=lambda r: r[0]):
            if not name.startswith(("rival", "clock", "team")):
                print(f"  {name:20s} {b:+.4f} ±{1.96 * s:.4f}  z {b / s:+.1f}")


if __name__ == "__main__":
    main(sys.argv[1])
