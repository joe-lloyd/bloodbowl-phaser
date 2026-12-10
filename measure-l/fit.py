import importlib.util
import json
import sys

import numpy as np

spec = importlib.util.spec_from_file_location("an", sys.argv[1])
src = open(sys.argv[1]).read().replace("\nmain()\n", "\n")
an = importlib.util.module_from_spec(spec)
exec(compile(src, sys.argv[1], "exec"), an.__dict__)
searches = [s for s in an.load(sys.argv[2:]) if len(s["options"]) > 1]
keys = an.prepare(searches, first=False)
F = len(keys)
beta = an.fit(searches, keys, 10.0, "own", np.ones(F))
counts = {k: int(sum((s["X"][:, :, i] != 0).sum() for s in searches)) for k, i in keys.items()}
rows = sorted(((k, round(float(beta[i]), 3), counts[k]) for k, i in keys.items()), key=lambda r: -abs(r[1]))
for k, b, c in rows:
    print(f"{k:34s} {b:+.3f} {c:8d}")
json.dump({k: b for k, b, c in rows if abs(b) >= 0.005 and c >= 200}, open("weights.json", "w"), indent=1, sort_keys=True)
