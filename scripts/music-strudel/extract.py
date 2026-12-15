"""Record every note the Overtime Python composer places, without rendering audio.

Run from anywhere with the score environment's Python:

    python extract.py ~/Music/IronDrive/Overtime 0 out.json

The composer writes each song in editions. Each edition loads the previous one's
audio, mutes some bars, adds new notes and splices bar regions over the older
audio. This script replays the same chain on note lists instead of audio, so the
result matches the shipped mix note for note.
"""

import importlib
import json
import os
import sys
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

R = 44100


class Tagged(np.ndarray):
    def __new__(cls, base, meta):
        tagged = np.asarray(base).view(cls)
        tagged.meta = meta
        return tagged

    def __array_finalize__(self, parent):
        self.meta = getattr(parent, "meta", None)


def silence(seconds, meta):
    return Tagged(np.zeros(round(seconds * R), "f"), meta)


class TaggedBank(dict):
    def __init__(self, name, data):
        super().__init__(data)
        self.name = name

    def __getitem__(self, key):
        return Tagged(dict.__getitem__(self, key), {"tone": self.name, "key": key})


@dataclass
class Edition:
    name: str
    events: list = field(default_factory=list)


STATE = {"edition": None, "size": 0}
OUTPUTS = {}


def caller_roles():
    names, frame = [], sys._getframe(2)
    while frame and frame.f_code.co_name not in ("run_edition", "first_edition") and len(names) < 8:
        names.append(frame.f_code.co_name)
        frame = frame.f_back
    return names


def call_site():
    frame = sys._getframe(2)
    return f"{Path(frame.f_code.co_filename).parent.name}/{Path(frame.f_code.co_filename).name}:{frame.f_lineno}"


def caller_scalars():
    scalars = sys._getframe(2).f_locals.items()
    return {k: v for k, v in scalars if isinstance(v, (int, float, str)) and not k.startswith("_")}


def record_add(player, bus, sound, position, gain, pan=0):
    meta = getattr(sound, "meta", None)
    STATE["edition"].events.append({
        "bus": bus,
        "t": float(player.bar * 16 + position),
        "len": len(sound) / (player.step * R),
        "gain": float(gain),
        "pan": float(pan),
        "src": dict(meta) if meta else {"tone": "fx", "locals": caller_scalars()},
        "roles": caller_roles(),
        "site": call_site(),
        "edition": STATE["edition"].name,
    })


def record_mute(player, start, stop, keys=None, amount=0):
    STATE["edition"].events = scaled(STATE["edition"].events, start, stop, keys, amount)


def scaled(events, start, stop, keys, amount):
    keys = list(keys) if keys is not None else None
    return [muted for e in events if (muted := apply_mute(e, start * 16, stop * 16, keys, amount)) is not None]


def in_region(event, start, stop, buses):
    return start * 16 <= event["t"] < stop * 16 and (buses is None or event["bus"] in buses)


def op_scale(op, events):
    return scaled(events, op["from"], op["to"], op.get("buses"), op["factor"])


def op_restore(op, events):
    kept = scaled(events, op["from"], op["to"], op.get("buses"), 0)
    source = [dict(e) for e in OUTPUTS[op["edition"]] if in_region(e, op["from"], op["to"], op.get("buses"))]
    return sorted(kept + source, key=lambda e: e["t"])


def op_copy(op, events):
    shift = (op["dest"] - op["from"]) * 16
    width = op["to"] - op["from"]
    kept = scaled(events, op["dest"], op["dest"] + width, op.get("buses"), 0)
    copies = [{**e, "t": e["t"] + shift, "gain": e["gain"] * op["factor"]} for e in events if in_region(e, op["from"], op["to"], op.get("buses"))]
    return sorted(kept + copies, key=lambda e: e["t"])


def op_fade(op, events):
    xs, ys = zip(*op["curve"])
    span = (op["to"] - op["from"]) * 16
    faded = []
    for e in events:
        if in_region(e, op["from"], op["to"], op.get("buses")):
            e = {**e, "gain": e["gain"] * float(np.interp((e["t"] - op["from"] * 16) / span, xs, ys))}
        faded.append(e)
    return faded


OPS = {"scale": op_scale, "restore": op_restore, "copy": op_copy, "fade": op_fade}


def apply_ops(ops, events):
    for op in ops or []:
        events = OPS[op["op"]](op, events)
    return events


def apply_mute(event, start, stop, keys, amount):
    if keys is not None and event["bus"] not in keys:
        return event
    end = event["t"] + event["len"]
    if end <= start or event["t"] >= stop:
        return event
    if event["t"] < start:
        return {**event, "len": start - event["t"]} if amount == 0 else event
    if amount == 0:
        return None
    return {**event, "gain": event["gain"] * amount}


def splice(new_events, old_events, regions):
    if regions is None:
        return new_events
    spans = [(a * 16, b * 16) for a, b in regions]
    inside = lambda t: any(a <= t < b for a, b in spans)
    kept = [clip_to(e, spans, inside=True) for e in new_events if inside(e["t"])]
    old = [clip_to(e, spans, inside=False) for e in old_events if not inside(e["t"])]
    return sorted(kept + old, key=lambda e: e["t"])


def clip_to(event, spans, inside):
    end = event["t"] + event["len"]
    for a, b in spans:
        boundary = b if inside and a <= event["t"] < b else a
        if (inside and a <= event["t"] < b) or (not inside and event["t"] < a < end):
            end = min(end, boundary)
    return {**event, "len": end - event["t"]}


def remap_sections(events, order):
    if order is None:
        return events
    moved = []
    for e in events:
        section = int(e["t"] // 64)
        if section in order:
            moved.append({**e, "t": order.index(section) * 64 + e["t"] % 64})
    return sorted(moved, key=lambda e: e["t"])


def stub_tones(tones):
    tones.chip = lambda m, d, v: silence(d, {"tone": "chip", "midi": m, "dur": d, "voice": v})
    tones.bass = lambda m, d: silence(d, {"tone": "bass", "midi": m, "dur": d})
    tones.guest = lambda v, m, d: silence(d, {"tone": "guest", "midi": m, "dur": d, "voice": v})
    tones.voice = lambda v, m, p: silence(p[0], {"tone": "voice", "midi": m, "dur": p[0], "delta": float(p[1]), "accent": bool(p[2]), "voice": v})
    tones.clean = lambda m, rr: silence(2, {"tone": "clean", "midi": m})
    lengths = {"k": .21, "s": .48, "g": .22, "h": .088, "o": .34, "r": .65, "b": .86, "c": 2.1, "a": 1.7, "z": 1.62}
    tones.drum = lambda k, j: silence(lengths.get(k, .52), {"tone": "drum", "kind": k})
    tones.guitar = lambda m, k, j: Tagged(tones.cabinet[f"{max(23, min(42, m))}-{k}-{j}"], {"tone": "guitar", "midi": m, "art": k})


def stub_edition_tones(module):
    if hasattr(module, "instrument"):
        module.instrument = lambda part, m, d: silence(d, {"tone": "instrument", "part": part, "midi": m, "dur": d})
    if hasattr(module, "fret"):
        module.fret = lambda part, m, d, approach: silence(d, {"tone": "instrument", "part": part, "midi": m, "dur": d, "approach": float(approach)})
    if hasattr(module, "prism"):
        module.prism = lambda v, m, p: silence(p[0], {"tone": "prism", "midi": m, "dur": p[0], "delta": float(p[1]), "accent": bool(p[2]), "voice": v})
    if hasattr(module, "bend"):
        module.bend = lambda m, d, contour: silence(d, {"tone": "bend", "midi": m, "dur": d, "contour": [list(c) for c in contour]})
    for name in ("takes", "short", "notes"):
        if isinstance(getattr(module, name, None), dict):
            setattr(module, name, TaggedBank(name, getattr(module, name)))


def load_composer(root):
    os.chdir(root)
    sys.path.insert(0, str(root))
    import soundfile
    soundfile.write = lambda *a, **k: None
    soundfile.read = lambda *a, start=None, stop=None, **k: (np.zeros(((stop or STATE["size"]) - (start or 0), 2), "f"), R)
    tones = importlib.import_module("tones")
    stub_tones(tones)
    arrange = importlib.import_module("arrange")
    arrange.Player.add = record_add
    mix = importlib.import_module("mix")
    mix.read = lambda n, k: np.zeros((STATE["size"], 2), "f")
    return arrange


def load_edition_module(name):
    module = importlib.import_module(name)
    stub_edition_tones(module)
    if hasattr(module, "Take"):
        module.Take.mute = record_mute
    return module


def run_edition(spec, song, previous_parts, previous_final):
    parts = remap_sections(previous_parts, spec.get("order"))
    final = remap_sections(previous_final, spec.get("order"))
    module = load_edition_module(spec["module"])
    STATE["edition"] = Edition(spec["name"])
    player = getattr(module, spec["player"])(*spec.get("args", [song]))
    STATE["size"] = player.size
    STATE["edition"].events = apply_ops(spec.get("before"), [dict(e) for e in parts])
    getattr(player, spec["method"])()
    OUTPUTS[spec["name"]] = apply_ops(spec.get("after"), STATE["edition"].events)
    mastered = apply_ops(spec.get("master"), OUTPUTS[spec["name"]])
    return OUTPUTS[spec["name"]], splice(mastered, final, spec.get("regions"))


def first_edition(arrange, song):
    STATE["edition"] = Edition("first")
    player = arrange.Player(song)
    STATE["size"] = player.size
    player.write()
    OUTPUTS["first"] = STATE["edition"].events
    return OUTPUTS["first"]


def bus_levels(parts, song):
    import soundfile
    levels = {}
    for path in sorted(Path(parts).glob(f"{song}-*.wav")):
        audio, _ = soundfile.read(path, dtype="float32")
        levels[path.stem.split("-", 1)[1]] = float(audio.std())
    return levels


def main():
    root, song, out = Path(sys.argv[1]).expanduser(), int(sys.argv[2]), Path(sys.argv[3]).resolve()
    chain = json.loads((Path(__file__).parent / "chains.json").read_text())[str(song)]
    levels = bus_levels(root / chain["parts"], song)
    arrange = load_composer(root)
    for name in chain.get("preload", []):
        load_edition_module(name)
    parts = events = first_edition(arrange, song)
    for spec in chain["editions"]:
        parts, events = run_edition(spec, song, parts, events)
    out.write_text(json.dumps({"song": song, "bus_levels": levels, "events": events}, indent=0))
    out.with_suffix(".editions.json").write_text(json.dumps(OUTPUTS))
    print(f"{len(events)} events -> {out}")


if __name__ == "__main__":
    main()
