"""Write Iron Drive's Strudel song from its captured score.

    /tmp/scoreenv/bin/python ironcapture.py ~/Music/IronDrive/Overtime/session capture/
    /tmp/scoreenv/bin/python ironsong.py ~/Music/IronDrive/Overtime/session capture/ ../../music/strudel

Every lane plays the notes the composer's scripts played, on the Overtime
pack's `iron_` instruments, into the bus that script rendered. The header's
`overtime.stage(...)` rebuilds the mix that turned those buses into the
game's three stems; ironmix.py checks that layout against the stems.
"""

import json
import math
import sys
from collections import Counter
from pathlib import Path

import ironmix
from generate import lane_body, lane_sections, section_labels, table
from mixstage import pan_position
from notation import UNITS, bar_string

BPM = 150
STEP = .1
BARS = 48
FORM_LETTERS = "IIVVCCHHBBFF"
LAYER_OF = {"I": "menu", "V": "drive", "C": "drive", "H": "final", "B": "final", "F": "final"}
SCENES = {"menu": (1, 0, 0), "drive": (.83, .72, 0), "final": (.76, .82, .92)}
IRON_LEVEL = {"menu": .68, "drive": .87, "final": .87}
BUSES = ["keys", "oldKit", "oldGuitar", "sub", "pulse", "kit", "blast", "chug", "chip", "industrial", "electric"]
ORBIT = {bus: 121 + i for i, bus in enumerate(BUSES)}
DRUM_SOUNDS = {"kick": "iron_kick", "sn": "iron_snare", "crash": "iron_crash", "tom": "iron_tom", "hat": "iron_hat", "open": "iron_open"}
SQRT2 = 2 ** .5
NOTE = {"kind": "note", "hold": True, "exact": True}
TOKEN = {"kind": "token", "hold": False}


def number(v):
    text = f"{v:.4g}"
    return text.replace("0.", ".", 1) if text.startswith("0.") else text.replace("-0.", "-.", 1)


def note(at, length, token, **extra):
    return {"t": round(at / STEP * 3) / 3, "len": length, "token": token, **extra}


def gaps(notes):
    ordered = sorted(notes, key=lambda n: n["t"])
    for n, following in zip(ordered, [*ordered[1:], None]):
        bar_end = (n["t"] // 16 + 1) * 16
        n["len"] = min(bar_end, following["t"] if following else bar_end) - n["t"]
    return ordered


def bars_of(notes, sound):
    per_bar = [[] for _ in range(BARS)]
    for n in notes:
        per_bar[int(n["t"] // 16) % BARS].append(n)
    return [bar_string(per_bar[b], b * 16, sound, False) for b in range(BARS)]


def stepwise(notes, values, fmt):
    for k in (1, 2, 4, 8, 16):
        by = {}
        if all(by.setdefault(round(n["t"]) % k, v) == v for n, v in zip(notes, values)):
            fill = Counter(values).most_common(1)[0][0]
            words = [fmt(by.get(j, fill)) for j in range(k)]
            return words[0] if k == 1 else f'"[{" ".join(words)}]*{16 // k}"'
    return None


def barwise(notes, values, fmt):
    for m in (2, 4, 8, 16, BARS):
        by = {}
        if all(by.setdefault(int(n["t"] // 16) % m, v) == v for n, v in zip(notes, values)):
            fill = Counter(values).most_common(1)[0][0]
            words = [fmt(by.get(j, fill)) for j in range(m)]
            runs = []
            for w in words:
                if runs and runs[-1][0] == w:
                    runs[-1][1] += 1
                else:
                    runs.append([w, 1])
            return '"<' + " ".join(w if c == 1 else f"{w}!{c}" for w, c in runs) + '>"'
    return None


class Lane:
    def __init__(self, name, notes, sound, head, chain, bus, controls=()):
        self.name, self.sound, self.head, self.chain, self.bus = name, sound, head, chain, bus
        self.notes = sorted(notes, key=lambda n: n["t"])
        self.controls = controls
        self.sections = lane_sections(bars_of(self.notes, sound))

    def control(self, name, read, fmt, labels):
        values = [read(n) for n in self.notes]
        simple = stepwise(self.notes, values, fmt) or barwise(self.notes, values, fmt)
        if simple is not None:
            return f".{name}({simple})"
        tokens = [{**n, "token": fmt(v)} for n, v in zip(self.notes, values)]
        sections = lane_sections(bars_of(tokens, {**self.sound, "kind": "value"}))
        return f".{name}(part({{\n{table(lane_body(sections, labels))},\n}}))"

    def text(self, labels):
        chain = self.chain + "".join(self.control(name, read, fmt, labels) for name, read, fmt in self.controls)
        body = table(lane_body(self.sections, labels))
        route = f".orbit(BUS.{self.bus})" if self.bus else ""
        return f"{self.name}: {self.head}(part({{\n{body},\n}})){chain}{route}.postgain(1)"


def panned(p):
    return pan_position(p)


def level(notes, panned_lane):
    return lambda n: n["g"] * (SQRT2 if panned_lane else 1)


def simple_lane(name, notes, sound, head, chain, bus, pans=True):
    pan_values = {n["p"] for n in notes}
    has_pan = pans and pan_values != {0}
    controls = [("gain", level(notes, has_pan), number)]
    if has_pan:
        controls.append(("pan", lambda n: panned(n["p"]), number))
    return Lane(name, notes, sound, head, chain, bus, controls)


def load(capture, which):
    return json.loads((capture / f"{which}-notes.json").read_text())["notes"]


def keys_lanes(strike):
    base = [n for n in strike if n["part"] == "base"]
    out = []
    pads = [n for n in base if n["call"][1] == "pad" and n["call"][3] == 2.1]
    for name, side in (("pad", -1), ("padAlt", 1)):
        notes = [note(n["at"], 16, n["call"][2], g=n["g"], p=n["p"]) for n in pads if (n["p"] > 0) == (side > 0)]
        g, p = notes[0]["g"], notes[0]["p"]
        detuned = [n for n in base if n["call"][1] == "pad" and n["call"][3] == 2.13 and (n["p"] > 0) != (side > 0)]
        dg, dp = detuned[0]["g"], detuned[0]["p"]
        chain = f".s('iron_pad').withHap(hold(21)).layer((x) => x.gain({number(g * SQRT2)}).pan({number(panned(p))}), (x) => x.tune(.097).withHap(hold(21.3)).gain({number(dg * SQRT2)}).pan({number(panned(dp))}))"
        out.append(Lane(name, notes, NOTE, "note", chain, "keys"))
    keys = [n for n in base if n["call"][1] == "keys"]
    roles = [
        ("keys", lambda n: n["call"][3] == 2.25, 22.5, ""),
        ("keysOctave", lambda n: n["call"][3] == 1.8, 18, ".nudge(.0068)"),
        ("arpLeft", lambda n: n["call"][3] == 1.45 and n["p"] < 0, 14.5, ""),
        ("arpRight", lambda n: n["call"][3] == 1.45 and n["p"] > 0, 14.5, ""),
        ("hook", lambda n: n["call"][3] == 1.38, 13.8, ""),
        ("fill", lambda n: n["call"][3] == 1.15, 11.5, ""),
    ]
    for name, keep, steps, extra in roles:
        chosen = [n for n in keys if keep(n)]
        notes = gaps([note(n["at"], 1, n["call"][2], g=n["g"], p=n["p"]) for n in chosen])
        if name.startswith("arp"):
            p = notes[0]["p"]
            lane = Lane(name, notes, NOTE, "note", f".s('iron_keys').withHap(hold({steps})).gain(rand.range({number(.075 * SQRT2)}, {number(.134 * SQRT2)})).pan({number(panned(p))})", "keys")
        else:
            lane = simple_lane(name, notes, NOTE, "note", f".s('iron_keys').withHap(hold({steps})){extra}", "keys")
        out.append(lane)
    return out


def kit_lanes(iron, part, bus, layered):
    kit = [n for n in iron if n["part"] == part]
    route = ".layer((x) => x.orbit(BUS.kit), (x) => x.orbit(BUS.oldKit))" if layered else ""
    out = []
    drums = [n for n in kit if n["call"][0] == "drum"]
    prefix = "" if part == "kit" else part
    groups = [("kick", ("kick",)), ("hats", ("hat", "open")), ("snare", ("sn",)), ("crash", ("crash",)), ("toms", ("tom",))]
    for name, kinds in groups:
        chosen = [note(n["at"], 1, DRUM_SOUNDS[n["call"][1]], g=n["g"], p=n["p"]) for n in drums if n["call"][1] in kinds]
        if chosen:
            lane_name = f"{prefix}{name.capitalize()}" if prefix else name
            out.append(simple_lane(lane_name, chosen, TOKEN, "s", route, None if layered else bus))
    bass = [n for n in kit if n["call"][:2] == ["instrument", "bass"]]
    if bass:
        notes = [note(n["at"], round(n["call"][3] / STEP), n["call"][2], g=n["g"], p=n["p"]) for n in bass]
        out.append(simple_lane("bass", notes, NOTE, "note", ".s('iron_bass')" + route, None if layered else bus))
    return out


def guitar_lanes(metal):
    gtr = [n for n in metal if n["part"] == "gtr" and n["call"][3] == -1]
    out = []
    for name, muted in (("guitarMute", True), ("guitarRing", False)):
        notes = [note(n["at"] + .003, n["call"][2], n["call"][1], g=n["g"]) for n in gtr if n["call"][4] == muted]
        g = notes[0]["g"]
        sound = "iron_strings_mute" if muted else "iron_strings"
        chain = f".s('{sound}').gain({number(g * SQRT2)}).layer((x) => x.side(-1).pan({number(panned(-.88))}), (x) => x.side(1).pan({number(panned(.88))}).nudge(.006))"
        out.append(Lane(name, notes, NOTE, "note", chain, "oldGuitar"))
    return out


def iron_lanes(iron):
    out = []
    sub = [n for n in iron if n["part"] == "sub"]
    machine = [note(n["at"], round(n["call"][2] / STEP), n["call"][1], g=n["g"], p=0) for n in sub if n["call"][0] == "machine"]
    slam_gain = next(n["g"] for n in sub if n["call"][0] == "slam")
    out.append(Lane("sub", machine, NOTE, "note", f".layer((x) => x.s('iron_machine').gain({number(machine[0]['g'])}), (x) => x.s('iron_slam').withHap(hold(2.4)).gain({number(slam_gain)}))", "sub"))
    pulse = [note(n["at"], 1, n["call"][1], g=n["g"], p=0) for n in iron if n["part"] == "pulse"]
    out.append(Lane("pulse", gaps(pulse), NOTE, "note", f".s('iron_slam').withHap(hold(3.2)).gain({number(pulse[0]['g'])})", "pulse"))
    blast = [n for n in iron if n["part"] == "blast"]
    for name, kind in (("blastKick", "kick"), ("blastCrash", "crash")):
        chosen = [note(n["at"], 1, DRUM_SOUNDS[kind], g=n["g"], p=n["p"]) for n in blast if n["call"][:2] == ["drum", kind]]
        out.append(simple_lane(name, chosen, TOKEN, "s", "", "blast"))
    trem = [note(n["at"], 1, n["call"][1], g=n["g"], p=n["p"]) for n in blast if n["call"][0] == "eight"]
    out.append(simple_lane("tremolo", trem, NOTE, "note", ".s('iron_eight_mute').side(1)", "blast"))
    return out + kit_lanes(iron, "kit", "kit", True)


def chug_lane(session):
    events = json.loads((session / "rifftry/events.json").read_text())
    hits = {}
    for m, d, _side, _mute, at, _g, _p in events:
        hits.setdefault(round(at / STEP), (m, round(d / STEP)))
    notes = [{"t": step, "len": length, "token": m} for step, (m, length) in hits.items()]
    return Lane("riff", notes, NOTE, "note", ".s('iron_chug').withHap(place).gain(1)", "chug")


ROLES = {"hook": (.25, .125), "echo": (.48, .06), "arp": (.25, .105), "run": (.5, .088)}


def role_of(level):
    return next(name for name, (_, g) in ROLES.items() if abs(g - level) < 1e-9)


def lead_notes(session):
    notes = json.loads((session / "rifftry/high/notes.json").read_text())
    out, prev = [], 64
    for m, length, part, at, level, p in notes:
        octave = part == .48
        out.append({"m": m, "length": length, "duty": part, "at": at, "level": level, "p": p, "glide": 0 if octave else max(-4, min(4, prev - m)), "role": role_of(level)})
        if not octave:
            prev = m
    return out


def chip_lanes(lead):
    out = []
    for role, (duty, _) in ROLES.items():
        notes = [note(n["at"], n["length"], n["m"], g=n["level"], p=n["p"]) for n in lead if n["role"] == role]
        name = "chip" if role == "hook" else f"chip{role.capitalize()}"
        duty_text = "" if duty == .25 else f".duty({number(duty)})"
        out.append(simple_lane(name, notes, NOTE, "note", f".s('iron_chip'){duty_text}", "chip"))
    return out


def overlaps(n, windows):
    return any(n["at"] < b and n["at"] + n["length"] * STEP > a for a, b in windows)


def industrial_lanes(lead, chart):
    out = []
    for role in ROLES:
        chosen = [n for n in lead if n["role"] == role and overlaps(n, chart["industrial"])]
        if not chosen:
            continue
        notes = [note(n["at"], n["length"], n["m"], g=n["level"], p=n["p"] * .34, glide=n["glide"]) for n in chosen]
        name = "industrial" if role == "hook" else f"industrial{role.capitalize()}"
        lane = simple_lane(name, notes, NOTE, "note", ".s('iron_industrial').accent(\"[1 0 0 0]*4\").withHap(sweep)", "industrial")
        if any(n["glide"] for n in notes):
            lane.controls.append(("glide", lambda n: n["glide"], number))
        out.append(lane)
    return out


def electric_lanes(lead, chart):
    out = []
    for name, octave, sound, p in (("leadGuitar", False, "iron_electric", ironmix.ELECTRIC_PANS[0]), ("leadGuitarOctave", True, "iron_electric_octave", ironmix.ELECTRIC_PANS[1])):
        chosen = [n for n in lead if (n["duty"] == .48) == octave and any(a <= n["at"] < b for a, b in chart["electric"])]
        notes = [note(n["at"], n["length"], n["m"]) for n in chosen]
        out.append(Lane(name, notes, NOTE, "note", f".s('{sound}').withHap(place).gain({number(SQRT2)}).pan({number(panned(p))})", "electric"))
    return out


def seconds(t):
    text = f"{t:.5f}".rstrip("0").rstrip(".")
    return text[1:] if text.startswith("0.") else text


def points(values):
    return "[" + ", ".join(f"[{seconds(t)}, {number(g)}]" for t, g in values) + "]"


def stage(numbers):
    layers = numbers["layers"]
    rides = numbers["rides"]
    taps = lambda spec: "[" + ", ".join(f"[{number(s)}, {number(g)}, '{r}']" for s, g, r in spec["taps"]) + "]"
    band = lambda spec: f"[{spec['band'][0]}, {spec['band'][1]}]"
    channels = lambda tilt: f"[{number(math.sqrt(tilt[0]))}, {number(math.sqrt(tilt[1]))}]"
    def inputs(weights, names):
        return "[" + ", ".join(f"[{names[k]}, {number(w)}]" for k, w in weights.items()) + "]"
    names = {"sub": "BUS.sub", "pulse": "BUS.pulse", "keys": "'keys'", "old": "'old'", "chug": "BUS.chug", "lead": "'lead'", "kit": "BUS.kit", "blast": "BUS.blast"}
    nodes = [
        f"{{name: 'keys', inputs: [[BUS.keys, 1]], effects: [{{room: 'iron-keys', wet: {ironmix.KEYS['wet']}}}, {{echo: [[{ironmix.KEYS['echo']}, {ironmix.KEYS['echo_gain']}, 'swap']]}}, {{drive: {number(numbers['keys_drive'])}, out: {ironmix.KEYS['out']}}}]}}",
        f"{{name: 'old', inputs: [[BUS.oldKit, {number(numbers['old_kit'])}], [BUS.oldGuitar, {number(numbers['old_guitar'])}]], effects: [{{room: 'iron-old', wet: {ironmix.OLD['wet']}}}, {{drive: {number(numbers['old_drive'])}, out: {ironmix.OLD['out']}}}]}}",
        f"{{name: 'chip', inputs: [[BUS.chip, 1]], effects: [{{echo: [[{ironmix.CHIP_ECHO['seconds']}, {ironmix.CHIP_ECHO['gain']}, 'swap']]}}, {{gain: {number(numbers['chip'])}}}, {{ride: RIDES.chip}}]}}",
        f"{{name: 'industrial', inputs: [[BUS.industrial, 1]], effects: [{{ride: RIDES.industrialWindows}}, {{echo: {taps(ironmix.INDUSTRIAL_TAPS)}, band: {band(ironmix.INDUSTRIAL_TAPS)}}}, {{channels: {channels(ironmix.TILT['industrial'])}}}, {{ride: RIDES.industrial}}]}}",
        f"{{name: 'electric', inputs: [[BUS.electric, 1]], effects: [{{ride: RIDES.electricWindows}}, {{echo: {taps(ironmix.ELECTRIC_TAPS)}, band: {band(ironmix.ELECTRIC_TAPS)}}}, {{room: 'iron-electric', wet: {ironmix.ELECTRIC_ROOM['wet']}}}, {{channels: {channels(ironmix.TILT['electric'])}}}, {{ride: RIDES.electric}}]}}",
        "{name: 'lead', inputs: [['chip', 1], ['industrial', 1], ['electric', 1]]}",
    ]
    for j, (name, room) in enumerate((("menu", "lanterns"), ("drive", "rush"), ("final", "overtime"))):
        layer = layers[room]
        nodes.append(f"{{name: '{name}', layer: {j}, inputs: {inputs(layer['weights'], names)}, effects: [{{room: 'iron-{room}', wet: {ironmix.ROOM['wet']}}}, {{drive: {number(layer['drive'])}, out: {ironmix.ROOM['out']}}}]}}")
    ride_lines = "\n".join(f"  {key}: {points(rides[source])}," for key, source in (("chip", "chip"), ("industrialWindows", "industrial_select"), ("industrial", "industrial"), ("electricWindows", "electric_select"), ("electric", "electric")))
    scenes = ", ".join(f"{name}: [{', '.join(number(g * IRON_LEVEL[name]) for g in gains)}]" for name, gains in SCENES.items())
    body = ",\n    ".join(nodes)
    return f"""const RIDES = {{
{ride_lines}
}}
const SCENES = {{{scenes}}}
await overtime.stage({{
  bpm: BPM,
  nodes: [
    {body},
  ],
  sections: FORM.map((name) => SCENES[layerOf(name)]),
}})
all((x) => overtime.warm(x, {{cps: BPM / 240, cycles: FORM.length * 4}}))
"""


HEADER = """setcpm({bpm} / 4)
const PACK = 'project://folder/overtime/'
const overtime = await fetch(PACK + 'overtime.mjs')
  .then((res) => res.text())
  .then((code) => import(URL.createObjectURL(new Blob([code], {{type: 'text/javascript'}}))))
  .then((pack) => pack.register(globalThis, PACK))

const BPM = {bpm}
const PLAY_LAYER = 'song'
const FORM = [{form}]
const LAYER_OF = {{{layers}}}
const BUS = {{{buses}}}

const letter = (name) => name.replace(/[0-9]+$/, '')
const lookup = (table, name) => {{
  const value = table[name] ?? table[letter(name)]
  return typeof value === 'string' ? lookup(table, value) : value
}}
const part = (sections) => arrange(...FORM.map((name) => [4, lookup(sections, name) ?? silence]))
const layerOf = (name) => (PLAY_LAYER === 'song' ? LAYER_OF[letter(name)] : PLAY_LAYER)
const steps = (hap) => hap.whole.end.sub(hap.whole.begin).valueOf() * 16
const hold = (length) => (hap) => hap.withValue((value) => ({{...value, clip: length / steps(hap)}}))
const place = (hap) => hap.withValue((value) => ({{...value, pos: hap.whole.begin.valueOf()}}))
const sweep = (hap) => hap.withValue((value) => ({{...value, sweep: .5 + .5 * Math.cos(Math.PI * hap.whole.begin.valueOf() / 2 + .55)}}))
{stage}"""


SCENE_LANE = "scene: s('ot_scene').n(arrange(...FORM.map((name, i) => [4, pure(i)])))"


def same_kit(metal, iron):
    def shape(notes):
        return [(round(n["at"] / STEP), n["call"][0], n["call"][1] if n["call"][0] == "drum" else tuple(n["call"][1:]), n["g"], n["p"]) for n in notes if n["part"] == "kit"]
    assert sorted(shape(metal)) == sorted(shape(iron)), "drive-metal.py's kit no longer matches iron-score.py's"


def main():
    session, capture, out_dir = (Path(a).expanduser() for a in sys.argv[1:4])
    ironmix.SESSION = session
    strike, metal, iron = (load(capture, w) for w in ("strike", "metal", "iron"))
    same_kit(metal, iron)
    chart = json.loads((session / "rifftry/layers/chart.json").read_text())
    lead = lead_notes(session)
    lanes = [
        *keys_lanes(strike),
        *guitar_lanes(metal),
        chug_lane(session),
        *iron_lanes(iron),
        *chip_lanes(lead),
        *industrial_lanes(lead, chart),
        *electric_lanes(lead, chart),
    ]
    labels = section_labels(FORM_LETTERS, [lane.sections for lane in lanes])
    body = "\n\n".join([*(lane.text(labels) for lane in lanes), SCENE_LANE])
    header = HEADER.format(
        bpm=BPM,
        form=", ".join(f"'{label}'" for label in labels),
        layers=", ".join(f"{k}: '{v}'" for k, v in LAYER_OF.items()),
        buses=", ".join(f"{bus}: {orbit}" for bus, orbit in ORBIT.items()),
        stage=stage(ironmix.stage_numbers(capture)),
    )
    out = out_dir / "iron-drive.js"
    out.write_text(header + "\n" + body + "\n")
    print(f"Iron Drive: {len(lanes)} lanes -> {out}")


if __name__ == "__main__":
    main()
