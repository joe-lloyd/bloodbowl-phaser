"""Write Iron Drive's note list from its score, in the same format extract.py writes.

    python3 iron.py ~/Music/IronDrive/Overtime/session out.json

Iron Drive predates the Overtime composer. Its riff and chip melody were saved
as note lists (rifftry/events.json and rifftry/high/notes.json). The drums,
bass, sub and blast parts follow iron-score.py, with the tables read from
ironamp.py. Part of the shipped mix came from older renders that no longer
exist, so this score covers every part that the scripts still describe.
"""

import ast
import json
import sys
from pathlib import Path

DRUM_KIND = {"kick": "k", "sn": "s", "crash": "c", "tom": "2", "hat": "h", "open": "o"}
PATTERNS = [
    ["0..00.0.0..00.0.", "0..0..0.00.0..0.", "0.00..0.0..0.00.", "0....00.0.0.1.0."],
    ["000.0.0.000.0...", "0.0...0.00.0.0..", "000.0.0.000.0.0.", "0..0..0.0..0...."],
    ["0.0.0.000.0.0.00", "0.000.0.0.000.0.", "0.0.0.000.0.0.00", "000.000.0.0.1.0."],
    ["0...0.0.0..0..0.", "0..0..0.0...0.0.", "0.0.0.0...0.0.0.", "0..0..0.0..0...."],
    ["0.....0.0....0..", "0..0..0...0..00.", "0.....0.0....0..", "0..0..0.0...1..."],
    ["0.000.0.0.000.0.", "0.0.0.000.000.0.", "000.0.0.000.0.0.", "0.0.0.0.0..0.00."],
]


def tables(path):
    found = {}
    for node in ast.parse(path.read_text()).body:
        if isinstance(node, ast.Assign) and node.targets[0].id in ("chords", "form"):
            found[node.targets[0].id] = eval(compile(ast.Expression(node.value), str(path), "eval"), {"__builtins__": {}})
    return found["chords"], found["form"]


def event(bus, step, length, gain, pan, src, site):
    return {"bus": bus, "t": step, "len": length, "gain": gain, "pan": pan, "src": src, "roles": [], "site": f"iron:{site}", "edition": "iron"}


def riff(events_path):
    out = []
    for m, d, side, mute, at, gain, pan in json.loads(events_path.read_text()):
        art = "palm" if mute else "ring"
        out.append(event("gtr", round(at * 10, 3), d * 10, gain, pan, {"tone": "guitar", "midi": m, "art": art}, "riff"))
    return out


def melody(notes_path, chart_path):
    chart = json.loads(chart_path.read_text())
    out = []
    for m, length, duty, at, level, pan in json.loads(notes_path.read_text()):
        role = {.25: "chip", .48: "echo"}.get(duty, "run")
        out.append(event("lead", round(at * 10, 3), length, level, pan, {"tone": "chip", "midi": m, "duty": duty}, role))
        for voice, windows in chart.items():
            if duty != .48 and any(a <= at < b for a, b in windows):
                out.append(event(voice, round(at * 10, 3), length, level, pan, {"tone": voice, "midi": m}, voice))
    return out


def low_parts(bar, pattern, root):
    out = []
    for i, b in enumerate(pattern):
        if b == ".":
            continue
        length = next((k - i for k in range(i + 1, 16) if pattern[k] != "."), 16 - i)
        m = root + int(b)
        low = m - 12 if m >= 37 else m
        step = bar * 16 + i
        if i % 2 == 0 or length > 1:
            out.append(event("sub", step, max(1, length), .33, 0, {"tone": "sub", "midi": low}, "sub"))
        if i in (0, 6, 8, 12):
            out.append(event("pulse", step, 3.2, .56, 0, {"tone": "sub", "midi": low}, "pulse"))
        out.append(event("kit", step, length, .33 if i % 2 == 0 else .22, 0, {"tone": "bass", "midi": m - 12 if m >= 39 else m}, "bass"))
    return out


def hit(bus, bar, i, kind, gain, pan=0):
    return event(bus, bar * 16 + i, 1, gain, pan, {"tone": "drum", "kind": DRUM_KIND[kind]}, "drums")


def kit(bar, section, pattern):
    out = []
    for i, b in enumerate(pattern):
        if b != "." and (i % 4 != 0 or i in (0, 8) or section == 4):
            out.append(hit("kit", bar, i, "kick", .56 if i % 2 == 0 else .445))
    out += [hit("kit", bar, i, "open" if i in (6, 14) else "hat", .186 if i % 4 == 0 else .128, -.36) for i in range(0, 16, 2)]
    out += [hit("kit", bar, i, "sn", .51) for i in ([8] if section in (1, 4) else [4, 12])]
    if bar % 4 == 0:
        out.append(hit("kit", bar, 0, "crash", .37, (-1) ** (bar // 4) * .48))
    if bar % 4 == 3:
        out += [hit("kit", bar, i, "tom", .24 + (i - 13) * .062, (i - 14) * .55) for i in (13, 14, 15)]
    return out


def blast(bar, section, pattern, root):
    out = []
    for i, b in enumerate(pattern):
        if b == "." and ((section != 4 and (i < 4 or 8 <= i <= 11)) or bar % 8 in (2, 6)):
            out.append(hit("blast", bar, i, "kick", .43 if i % 2 else .49))
        if section == 4 and i not in (0, 6, 8, 13):
            continue
        if i % 4 == 0:
            out.append(hit("blast", bar, i, "crash", .135, .48))
        if section in (1, 2, 5) and bar % 4 != 3:
            trem = root + 12 + (7 if i % 8 == 6 else 0)
            out.append(event("blast", bar * 16 + i, 1, .108 if i % 2 else .085, .32, {"tone": "guitar", "midi": trem, "art": "palm"}, "tremolo"))
    return out


def score(chords, form):
    out = []
    for bar, chord in enumerate(form):
        root = chords[chord][0]
        section = bar // 8
        pattern = PATTERNS[section][bar % 4]
        out += low_parts(bar, pattern, root) + kit(bar, section, pattern) + blast(bar, section, pattern, root)
    return out


def bus_levels(events, steps):
    energy = {}
    for e in events:
        energy[e["bus"]] = energy.get(e["bus"], 0) + e["gain"] ** 2 * min(e["len"], 4)
    return {bus: (total / steps) ** .5 for bus, total in energy.items()}


def main():
    session, out = Path(sys.argv[1]).expanduser(), Path(sys.argv[2])
    chords, form = tables(session / "ironamp.py")
    rifftry = session / "rifftry"
    events = riff(rifftry / "events.json") + melody(rifftry / "high/notes.json", rifftry / "layers/chart.json") + score(chords, form)
    events.sort(key=lambda e: e["t"])
    out.write_text(json.dumps({"song": "iron", "bus_levels": bus_levels(events, len(form) * 16), "events": events}))
    print(f"{len(events)} events -> {out}")


if __name__ == "__main__":
    main()
