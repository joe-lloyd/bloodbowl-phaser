"""Write a Strudel song from the note list extract.py recorded.

    python3 generate.py events.json ../../music/strudel

Python standard library only. Lanes come from layout.py, sounds from sounds.py
and each song's tempo, form and mix from chains.json.
"""

import json
import statistics
import sys
from collections import defaultdict
from pathlib import Path

from dynamics import common, main_gain, section_factors, token_levels, unit_gains, velocity_pattern
from lanes import assign, collapse, main_bus_of
from mixstage import SCENE_LANE, pan_position, route
from mixstage import header as mix_header
from layout import lanes_for
from notation import bar_string, section_string
from sounds import sound_for

HERE = Path(__file__).resolve().parent
SCENES = {"menu": (1, 0, 0), "drive": (.83, .72, 0), "final": (.76, .82, .92)}
SCENE_OF = dict(I="menu", G="menu", S="menu", W="drive", V="drive", A="drive", C="drive", J="drive", Q="drive", L="drive", R="drive", M="drive", K="drive", E="drive", Y="drive", U="drive", B="final", H="final", T="final", F="final", D="final", X="final", P="final", N="final", Z="final")
WEIGHTS = {
    "chip": (.45, .088, .08), "clean": (.32, .058, 0), "guest": (.37, .105, .05), "pulse": (.88, 0, 0),
    "guitar": (.31, 1.08, .12), "bass": (0, .52, 0), "kit": (0, .89, 0), "cym": (0, .175, 0),
    "lead": (.23, .36, .076), "blast": (0, 0, .67), "edge": (0, .057, .69), "scream": (0, 0, .143), "air": (.062, .14, .037),
}
MASTER = .11
BARS = [64]


class Song:
    def __init__(self, number, chain, data, sample_levels):
        self.number = number
        self.chain = chain
        self.flats = chain["flats"]
        self.sample_levels = sample_levels
        self.bus_levels = {**data["bus_levels"], "feature": 1.0}
        self.weights = self.mix_weights()
        self.scenes = {**SCENES, **({"blend": tuple(chain["blend"])} if "blend" in chain else {})}

    def mix_weights(self):
        weights = dict(WEIGHTS)
        for bus, change in self.chain.get("weights", {}).items():
            weights[bus] = tuple(w * change["scale"] for w in weights[bus]) if isinstance(change, dict) else tuple(change)
        if "feature" in self.chain:
            weights["feature"] = tuple(self.chain["feature"])
        return weights

    def scene_of(self, letter):
        return "blend" if "blend" in self.scenes else SCENE_OF[letter]

    def scene_levels(self, notes, main_bus):
        totals = defaultdict(float)
        for n in notes:
            for bus, gain in n["gains"].items():
                totals[bus] += gain
        main = totals[main_bus] or 1
        return {
            scene: sum(totals[b] / main * sum(l * w for l, w in zip(layers, self.weights.get(b, (0, 0, 0)))) / max(self.bus_levels.get(b, 1), 1e-6) for b in totals)
            for scene, layers in self.scenes.items()
        }


def section_labels(form, contents):
    labels, seen = [], defaultdict(list)
    for index, letter in enumerate(form):
        signature = tuple(c[index] for c in contents)
        classes = seen[letter]
        if signature not in classes:
            classes.append(signature)
        number = classes.index(signature) + 1
        labels.append(letter if number == 1 else f"{letter}{number}")
    return labels


def bars_of(notes, sound, flats):
    per_bar = defaultdict(list)
    for n in notes:
        per_bar[int(n["t"] // 16) % BARS[0]].append(n)
    return [bar_string(per_bar[b], b * 16, sound, flats) for b in range(BARS[0])]


def lane_sections(bars):
    return [section_string(bars[i * 4:(i + 1) * 4]) for i in range(len(bars) // 4)]


def lane_body(sections, labels):
    entries, written, first = [], {}, {}
    for label, content in zip(labels, sections):
        letter = label.rstrip("0123456789")
        if label in written:
            continue
        fallback = written.get(letter)
        written[label] = content
        if (label != letter and fallback == content) or (content == '"~"' and fallback is None and label == letter):
            continue
        entries.append((label, f"'{first[content]}'" if content in first and content != '"~"' else content))
        first.setdefault(content, label)
    return entries


def table(entries):
    return ",\n".join(f"  {label}: {content}" for label, content in entries)


CONTROLS = {
    "glide": lambda src: f"{src.get('delta', src.get('approach', 0)):g}",
    "accent": lambda src: "1" if src.get("accent") else "0",
}


def control(name, notes, labels, flats):
    read = CONTROLS[name]
    values = {read(n["event"]["src"]) for n in notes}
    if len(values) == 1:
        value = values.pop()
        return "" if value == "0" else f".{name}({value})"
    tokens = [{**n, "token": read(n["event"]["src"])} for n in notes]
    entries = lane_body(lane_sections(bars_of(tokens, {"kind": "value", "hold": True}, flats)), labels)
    return f".{name}(part({{\n{table(entries)},\n}}))"


def gain_expression(levels, factors):
    layer = ", ".join(f"{k}: {v:.3g}" for k, v in levels.items())
    if not factors:
        return f".gain(level({{{layer}}}))"
    sections = ", ".join(f"{k}: {v:g}" for k, v in sorted(factors.items()))
    return f".gain(level({{{layer}}}, {{{sections}}}))"


def build_lane(song, spec, events):
    prism = any(e["src"]["tone"] == "prism" for e in events)
    fret = any("approach" in e["src"] for e in events)
    sound = sound_for(spec["sound"], song.number, prism, fret)
    main_bus = main_bus_of(spec, events)
    notes = collapse(spec, sound, events, main_bus)
    return {"spec": spec, "sound": sound, "notes": notes, "main_bus": main_bus, "sections": lane_sections(bars_of(notes, sound, song.flats))}


def loudness(song, lane):
    sound, notes, main_bus = lane["sound"], lane["notes"], lane["main_bus"]
    if sound["kind"] == "token":
        medians, reference, relative = token_levels(notes, main_bus, defaultdict(lambda: 1.0) if sound.get("pack") else song.sample_levels)
        return unit_gains(notes, main_bus, medians), reference, relative
    base = common(main_gain(n, main_bus) for n in notes)
    scale = 1 / song.sample_levels[sound["sample"]] if "sample" in sound else sound["level"]
    return unit_gains(notes, main_bus), base * scale, None


def side_pans(lane):
    pans = [p for n in lane["notes"] for p in n["main_pans"] or n["pans"]]
    spread = statistics.mean(abs(p) for p in pans) if pans else .91
    return pan_position(-spread), pan_position(spread)


def placement(lane, mixed):
    if lane["sound"].get("doubled"):
        takes = lane["sound"]["takes"]
        left, right = (f"{p:.3f}" for p in side_pans(lane)) if mixed else (".05", ".95")
        return f".layer((x) => x.n(irand({takes})).pan({left}), (x) => x.n(irand({takes}).add({takes // 3}).mod({takes})).pan({right}).nudge(.003))"
    pan = statistics.mean(p for n in lane["notes"] for p in n["pans"])
    if abs(pan) <= .08:
        return ""
    return f".pan({pan_position(pan):.3f})" if mixed else f".pan({(pan + 1) / 2:.2f})"


def mixed_gain(lane, amplitude, factors):
    panned = lane["sound"].get("doubled") or abs(statistics.mean(p for n in lane["notes"] for p in n["pans"])) > .08
    base = amplitude * (2 ** .5 if panned else 1)
    if not factors:
        return f".gain(level({base:.4g}))"
    sections = ", ".join(f"{k}: {v:g}" for k, v in sorted(factors.items()))
    return f".gain(level({base:.4g}, {{{sections}}}))"


def finish_lane(song, lane, labels):
    spec, sound, notes = lane["spec"], lane["sound"], lane["notes"]
    gains, amplitude, relative = loudness(song, lane)
    factors, all_factors = section_factors(notes, gains, labels)
    mixed = song.number != "iron"
    chain = sound["chain"]
    for name in ("glide", "accent"):
        if sound.get(name):
            chain += control(name, notes, labels, song.flats)
    if mixed:
        chain += mixed_gain(lane, amplitude, factors)
    else:
        layers = {k: round(v * amplitude * MASTER, 3) for k, v in song.scene_levels(notes, lane["main_bus"]).items()}
        chain += gain_expression(layers, factors)
    if relative:
        chain += ".fmap(byDrum({" + ", ".join(f"{t}: {v:g}" for t, v in relative.items()) + "}))"
    velocity = velocity_pattern(notes, gains, labels, all_factors)
    if velocity:
        chain += f'.velocity("{velocity}")'
    chain += placement(lane, mixed) + (route(lane) if mixed else "") + ".postgain(1)"
    head = "s" if sound["kind"] == "token" else "note"
    return f"{spec['name']}: {head}(part({{\n{table(lane_body(lane['sections'], labels))},\n}})){chain}"


HEADER = """setcpm({bpm} / 4)
samples('./audio/strudel.json')
{pack}
const BPM = {bpm}
const DOTTED_EIGHTH = 45 / BPM
const PLAY_LAYER = 'song'
const FORM = [{form}]
const LAYER_OF = {{{layers}}}

const letter = (name) => name.replace(/[0-9]+$/, '')
const lookup = (table, name) => {{
  const value = table[name] ?? table[letter(name)]
  return typeof value === 'string' ? lookup(table, value) : value
}}
const part = (sections) => arrange(...FORM.map((name) => [4, lookup(sections, name) ?? silence]))
const layerOf = (name) => (PLAY_LAYER === 'song' ? LAYER_OF[letter(name)] : PLAY_LAYER)
{level}
const byDrum = (levels) => (value) => ({{...value, gain: value.gain * (levels[value.s] ?? 1)}})
{mute}{mix}"""
LAYER_LEVEL = "const level = (layers, sections = {}) => arrange(...FORM.map((name) => [4, pure(layers[layerOf(name)] * (lookup(sections, name) ?? 1))]))"
MIX_LEVEL = "const level = (base, sections = {}) => arrange(...FORM.map((name) => [4, pure(base * (lookup(sections, name) ?? 1))]))"
ROOM = "\nall((x) => x.room(.12).roomsize(1.1))\n"


MUTE = """
const steps = (hap) => hap.whole.end.sub(hap.whole.begin).valueOf() * 16
const mute = (longest) => (hap) => hap.withValue((value) => ({...value, clip: Math.min(steps(hap) - .08, longest) / steps(hap)}))
"""
PACK = """const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))))
  .then((pack) => pack.register(globalThis, PACK))
"""


def header(song, labels, body):
    form = ", ".join(f"'{l}'" for l in labels)
    letters = sorted(set(song.chain["form"]))
    layers = ", ".join(f"{l}: '{song.scene_of(l)}'" for l in letters)
    mixed = song.number != "iron"
    return HEADER.format(
        bpm=song.chain["bpm"],
        form=form,
        layers=layers,
        level=MIX_LEVEL if mixed else LAYER_LEVEL,
        mute=MUTE if "mute(" in body else "",
        pack=PACK if mixed else "",
        mix=mix_header(song.number, song.chain, song.weights, labels) if mixed else ROOM,
    )


def main():
    events_path, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    data = json.loads(events_path.read_text())
    number = data["song"]
    chain = json.loads((HERE / "chains.json").read_text())[str(number)]
    BARS[0] = len(chain["form"]) * 4
    song = Song(number, chain, data, json.loads((HERE / "levels.json").read_text()))
    specs = lanes_for(number, chain["bpm"])
    claimed = assign(specs, data["events"])
    lanes = [build_lane(song, spec, claimed[spec["name"]]) for spec in specs if claimed.get(spec["name"])]
    labels = section_labels(chain["form"], [lane["sections"] for lane in lanes])
    body = "\n\n".join([*(finish_lane(song, lane, labels) for lane in lanes), *([SCENE_LANE] if number != "iron" else [])])
    out = out_dir / f"{chain['slug']}.js"
    out.write_text(header(song, labels, body) + "\n" + body + "\n")
    print(f"{chain['name']}: {len(lanes)} lanes, {len(claimed.get(None, []))} unclaimed -> {out}")
    for e in claimed.get(None, [])[:8]:
        print("  unclaimed", e["bus"], e["site"], e["src"]["tone"], e["src"].get("part"))


if __name__ == "__main__":
    main()
