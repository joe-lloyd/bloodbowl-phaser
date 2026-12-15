"""The composer's mix stage for the Overtime songs: buses, layers and pans.

Each lane plays into the Strudel orbit of the composer bus it came from. The
Overtime pack colours each bus, sums the buses into the menu, drive and final
layers, and switches layers with the song's scene lane.
"""

import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
BUSES = ["chip", "clean", "guest", "pulse", "guitar", "bass", "kit", "cym", "lead", "blast", "edge", "scream", "air", "feature"]
ORBITS = {bus: 101 + i for i, bus in enumerate(BUSES)}
KINDS = {"chip": "solo", "scream": "solo", "lead": "solo", "guest": "solo", "clean": "solo", "kit": "drums", "blast": "drums", "cym": "drums", "guitar": "guitar", "edge": "guitar", "bass": "bass", "pulse": "plain", "air": "plain"}
LONG_ECHO = {"clean", "lead"}
SCENES = {"menu": [1, 0, 0], "drive": [0.83, 0.72, 0], "final": [0.76, 0.82, 0.92]}
REQUIEM_BOOST = (40, 48, [1.028, 1.077, 1.086])
SMALL_SEND = 0.05


def pan_position(pan):
    return 2 / math.pi * math.asin(math.sqrt((1 + max(-1, min(1, pan))) / 2))


def numbers(values):
    return "[" + ", ".join(f"{v:.6g}" for v in values) + "]"


def bus_line(song, bus, weights, scale):
    kind = KINDS[bus]
    echo = (0.25 if bus in LONG_ECHO else 0.15) if kind == "solo" else 0
    width = 0.6 if bus == "guest" and song == 4 else 1
    return f"    {{orbit: BUS.{bus}, kind: '{kind}', scale: {numbers(scale)}, echo: {echo:g}, width: {width:g}, weights: {numbers(weights)}}},"


def boosts(song, labels):
    if song != 0:
        return "{}"
    start, stop, gains = REQUIEM_BOOST
    names = sorted({labels[i] for i in range(start // 4, stop // 4)})
    return "{" + ", ".join(f"{name}: {numbers(gains)}" for name in names) + "}"


def header(song, chain, weights, labels):
    mixes = json.loads((HERE / "mixes.json").read_text())[str(song)]
    scenes = {**SCENES, **({"blend": chain["blend"]} if "blend" in chain else {})}
    buses = "\n".join(bus_line(song, bus, weights[bus], mixes["buses"][bus]) for bus in KINDS if bus in weights)
    feature = f"{{orbit: BUS.feature, weights: {numbers(chain['feature'])}, space: {'true' if song == 4 else 'false'}}}" if "feature" in chain else "null"
    return f"""
const BUS = {{{", ".join(f"{bus}: {orbit}" for bus, orbit in ORBITS.items())}}}
const SCENES = {{{", ".join(f"{name}: {numbers(gains)}" for name, gains in scenes.items())}}}
const BOOST = {boosts(song, labels)}
await overtime.mix({{
  bpm: BPM,
  buses: [
{buses}
  ],
  feature: {feature},
  layers: {numbers(mixes["layers"])},
  final: {mixes["final"]:.6g},
  sections: FORM.map((name) => SCENES[layerOf(name)].map((gain, j) => gain * (BOOST[name]?.[j] ?? 1))),
}})
"""


SCENE_LANE = "scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))"


def sends(lane):
    totals = {}
    for note in lane["notes"]:
        for bus, gain in note["gains"].items():
            totals[bus] = totals.get(bus, 0) + gain
    main = totals.get(lane["main_bus"]) or 1
    return [(bus, totals[bus] / main) for bus in BUSES if bus in totals and bus != lane["main_bus"] and totals[bus] / main >= SMALL_SEND]


def route(lane):
    main = f"BUS.{lane['main_bus']}"
    extra = sends(lane)
    if not extra:
        return f".orbit({main})"
    layers = [f"(x) => x.orbit({main})", *(f"(x) => x.orbit(BUS.{bus}).mul(gain({share:.3g}))" for bus, share in extra)]
    return f".layer({', '.join(layers)})"
