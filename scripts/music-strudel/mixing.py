"""Measure the constants the composer's mix stage needs for each Overtime song.

    python mixing.py ~/Music/IronDrive/Overtime mixes.json

The composer normalized each bus by its loudness over the whole song, and
levelled each layer and the final mix to a loudness target. A live mix cannot
measure a whole song before it plays, so this script runs the final take's
mix on its multitracks and records those numbers.
"""

import importlib
import json
import os
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

from generate import SCENE_OF

HERE = Path(__file__).resolve().parent
LAYER_TARGETS = [-16.2, -13.6, -16.3]
FINAL_TARGET = -14.5
REQUIEM_CUT = (40, 48, [1.028, 1.077, 1.086])


def song_weights(mix, chain):
    weights = dict(mix.weights)
    for bus, change in chain.get("weights", {}).items():
        weights[bus] = tuple(w * change["scale"] for w in weights[bus]) if isinstance(change, dict) else tuple(change)
    return weights


def bus_scales(mix, n, buses):
    real = mix.rms
    seen = []
    mix.rms = lambda x: (seen.append(float(x.std())), x / max(0.00001, x.std()))[1]
    scales = {}
    for bus in buses:
        seen.clear()
        mix.color(n, bus)
        scales[bus] = seen[:2]
    mix.rms = real
    return scales


def span(size, start, stop):
    return slice(round(start * size / 64), round(stop * size / 64))


def layers(mix, n, chain, parts):
    stages = mix.stage(n)
    feature = parts.get("feature")
    if "feature" in chain and feature is not None:
        if n == 4:
            feature = mix.space(feature, 1.02, 0.16, 781)
            feature += mix.delay(feature, 45 / chain["bpm"]) * 0.217 + mix.delay(feature, 90 / chain["bpm"]) * 0.091
        for j, weight in enumerate(chain["feature"]):
            stages[j] += feature * weight
    if n == 0:
        start, stop, gains = REQUIEM_CUT
        for j, gain in enumerate(gains):
            stages[j, span(stages.shape[1], start, stop)] *= gain
    return stages


def song_mix(mix, chain, stages):
    if "blend" in chain:
        return mix.combine(stages, chain["blend"])
    scenes = [["menu", "drive", "final"].index(SCENE_OF[c]) for c in chain["form"]]
    size = stages.shape[1]
    return np.concatenate([mix.combine(stages[:, span(size, i * 4, i * 4 + 4)], mix.scene[g]) for i, g in enumerate(scenes)])


def measure(root, n, chain):
    for module in chain.get("preload", []):
        importlib.import_module(module)
    mix = importlib.import_module("mix")
    from revision.recut import curve

    parts = {path.stem.split("-", 1)[1]: sf.read(path, dtype="float32")[0] for path in (root / chain["parts"]).glob(f"{n}-*.wav")}
    mix.read = lambda _n, k: parts[k]
    mix.write = lambda _n, _k, x: x
    mix.weights = song_weights(mix, chain)
    scales = bus_scales(mix, n, list(mix.weights))
    stages = layers(mix, n, chain, parts)
    gains = []
    for j, target in enumerate(LAYER_TARGETS):
        shaped = curve(stages[j])
        gains.append(float(10 ** ((target - mix.meter.integrated_loudness(shaped)) / 20)))
        stages[j] = shaped * gains[-1]
    peak = np.maximum.reduce([np.max(np.abs(mix.combine(stages, g)), axis=1) for g in mix.scene])
    stages *= mix.limit(peak * 1.085)
    final = float(10 ** ((FINAL_TARGET - mix.meter.integrated_loudness(song_mix(mix, chain, stages))) / 20))
    return {"buses": scales, "layers": gains, "final": final}


def main():
    root, out = Path(sys.argv[1]).expanduser(), Path(sys.argv[2]).resolve()
    chains = json.loads((HERE / "chains.json").read_text())
    os.chdir(root)
    sys.path.insert(0, str(root))
    result = {}
    for n in ("0", "2", "3", "4"):
        result[n] = measure(root, int(n), chains[n])
        print(chains[n]["name"], result[n]["layers"], result[n]["final"], flush=True)
    out.write_text(json.dumps(result, indent=1) + "\n")


if __name__ == "__main__":
    main()
