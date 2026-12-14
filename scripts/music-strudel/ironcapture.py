"""Record every note that Iron Drive's scripts play, with the mix constants around them.

    /tmp/scoreenv/bin/python ironcapture.py ~/Music/IronDrive/Overtime/session out/

Iron Drive's three game stems were built by a chain of scripts:

- strike.py score() rendered the keys and pad bed (/tmp/drive2/lanterns.mp3).
- drive-metal.py rendered an older drum, bass and guitar bed (/tmp/drive2/rush.mp3).
- iron-score.py played the sub, pulse, kit, blast and chip parts on top.
- rifftry/ re-amped the riff and a lead guitar through a NAM amp model, added an
  industrial synth, and mastered the three layers (rifftry/layers/master.py).

This script runs the first three scripts with a recorder on `put`, so each
note is captured with the instrument call that made it, its time, gain and pan.
It checks that the notes rebuild each buffer exactly, then writes, for each
script (strike, metal, iron):

- <script>-notes.json: every note, by part.
- <script>-buffers.npz: the rendered parts, for checking the mix rebuild.
- <script>-rooms.npz: the noise impulse responses of its room() calls.

It also replays the lead guitar's amp re-recording into electric-dry.npy.
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
from collections import namedtuple
from pathlib import Path

import numpy as np

SCRIPTS = ("strike", "metal", "iron")
Script = namedtuple("Script", "file names upto")
REPLAYS = {
    "metal": Script("drive-metal.py", ("kit", "gtr"), None),
    "iron": Script("iron-score.py", ("kit", "gtr", "lead", "blast", "sub", "pulse"), "def rms(x)"),
}
LOOP = "for bar,c in enumerate(form):"
FRESH = 815


class Recorder:
    def __init__(self, strike):
        self.strike = strike
        self.original_put = strike.put
        self.original_room = strike.room
        self.tags = {}
        self.keep = []
        self.calls = []
        self.rooms = []

    def tag(self, kind, fn):
        def tagged(*args):
            x = fn(*args)
            if id(x) not in self.tags:
                self.tags[id(x)] = [kind, *args]
                self.keep.append(x)
            return x
        tagged.cache_clear = getattr(fn, "cache_clear", lambda: None)
        return tagged

    def tag_hits(self, hits):
        for kind, variants in hits.items():
            for j, x in enumerate(variants):
                self.tags[id(x)] = ["drum", kind, j]
                self.keep.append(x)

    def put(self, buf, x, at, g=1, p=0):
        self.calls.append((id(buf), id(x), at, g, p, x))
        self.original_put(buf, x, at, g, p)

    def room(self, x, d, wet, loop=False):
        self.rooms.append({"d": d, "wet": wet, "loop": loop, "ir": impulse(self.strike, d, self.strike.rng.bit_generator.state)})
        return self.original_room(x, d, wet, loop)

    def notes(self, buffers):
        names = {id(b): name for name, b in buffers.items()}
        out = []
        for buf, x, at, g, p, _ in self.calls:
            if buf not in names:
                continue
            out.append({"part": names[buf], "call": self.tags[x], "at": at, "g": g, "p": p})
        return out

    def check(self, buffers):
        for name, b in buffers.items():
            rebuilt = np.zeros_like(b)
            for buf, _, at, g, p, x in self.calls:
                if buf == id(b):
                    self.original_put(rebuilt, x, at, g, p)
            assert np.array_equal(rebuilt, b), name


def impulse(strike, d, state):
    rng = np.random.default_rng()
    rng.bit_generator.state = state
    t = strike.time(d)
    out = []
    for _ in range(2):
        x = rng.normal(size=len(t))
        x = strike.filt(x, [220, 7400])
        x = x / max(1e-8, abs(x).max())
        ir = x * strike.env(t, .022, d / 6)
        out.append(ir / np.linalg.norm(ir))
    return np.stack(out, axis=1)


def fresh(strike):
    strike.rng.bit_generator.state = np.random.default_rng(FRESH).bit_generator.state


def run_strike(strike, rec):
    fresh(strike)
    made = {}
    strike.put = rec.put
    strike.instrument = rec.tag("instrument", strike.instrument)
    strike.room = rec.room
    strike.save = lambda name, x: made.setdefault(name, x)
    buffers = {}
    original_zeros = np.zeros

    def zeros(shape, *a, **k):
        x = original_zeros(shape, *a, **k)
        if isinstance(shape, tuple) and shape[1:] == (2,) and len(buffers) < 3:
            buffers[("base", "kit", "edge")[len(buffers)]] = x
        return x

    np.zeros = zeros
    try:
        strike.score()
    finally:
        np.zeros = original_zeros
    return {"base": buffers["base"]}, made


def split_exec(source, ns, patch):
    head, loop = source.split(LOOP)
    exec(compile(head, "head", "exec"), ns)
    patch(ns)
    body = LOOP + loop
    return body


def run_script(session, script, rec):
    fresh(rec.strike)
    ns = {"__name__": "capture"}
    path = session / script.file
    source = path.read_text()
    if script.upto:
        source = source.split(script.upto)[0]

    def patch(ns):
        for name in ("strings", "chip", "eight", "machine", "slam", "instrument"):
            if name in ns:
                getattr(ns[name], "cache_clear", lambda: None)()
                ns[name] = rec.tag(name, ns[name])
        rec.tag_hits(ns["hits"])
        ns["put"] = rec.put
        ns["room"] = rec.room
        ns["save"] = lambda name, x: ns.setdefault("made", {}).setdefault(name, x)

    body = split_exec(source, ns, patch)
    exec(compile(body, str(path), "exec"), ns)
    return {name: ns[name] for name in script.names}, ns.get("made", {})


def part(session, which, out):
    sys.path.insert(0, str(session))
    import strike
    rec = Recorder(strike)
    if which == "strike":
        buffers, made = run_strike(strike, rec)
    else:
        import ironamp
        for fn in (ironamp.eight, ironamp.machine, ironamp.slam, ironamp.chip, strike.instrument):
            fn.cache_clear()
        buffers, made = run_script(session, REPLAYS[which], rec)
    rec.check(buffers)
    notes = rec.notes(buffers)
    np.savez(out / f"{which}-buffers.npz", **buffers, **{f"made_{k}": v for k, v in made.items()})
    np.savez(out / f"{which}-rooms.npz", **{f"room{i}": r["ir"] for i, r in enumerate(rec.rooms)})
    (out / f"{which}-notes.json").write_text(json.dumps({"notes": notes, "rooms": [{k: v for k, v in r.items() if k != "ir"} for r in rec.rooms]}))
    print(which, len(notes), "notes", {k: round(float(v.std()), 5) for k, v in buffers.items()}, len(rec.rooms), "rooms", flush=True)


def main():
    if sys.argv[1] == "part":
        part(Path(sys.argv[2]), sys.argv[3], Path(sys.argv[4]))
        return
    if sys.argv[1] == "electric":
        electric(Path(sys.argv[2]).expanduser(), Path(sys.argv[3]))
        return
    session, out = Path(sys.argv[1]).expanduser(), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    for which in SCRIPTS:
        subprocess.run([sys.executable, __file__, "part", str(session), which, str(out)], check=True)
    subprocess.run([sys.executable, __file__, "electric", str(session), str(out)], check=True)



ELECTRIC_SAMPLES = ("G3_s4", "B3_s5", "C#4_s5", "E4_s6", "G4_s6", "B4_s6", "C5_s6", "D5_s6", "F5_s6")


def electric(session, out):
    """Replay the lead guitar's NAM re-amp (rifftry/high/guitar.py, amp.mjs, process.py) up to its dry stereo mix."""
    samples = session.parent / "samples"
    high = session / "rifftry/high"
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        for wav in samples.glob("*.wav"):
            if wav.name.split("_0")[0] in ELECTRIC_SAMPLES:
                (work / wav.name).symlink_to(wav)
        (work / "package").symlink_to(samples / "package")
        shutil.copy(samples / "amp.nam", work)
        shutil.copy(high / "notes.json", work)
        shutil.copy(session / "rifftry/amp.mjs", work)
        subprocess.run([sys.executable, str(high / "guitar.py")], cwd=work, check=True, stdout=subprocess.DEVNULL)
        subprocess.run(["node", "amp.mjs"], cwd=work, check=True)
        source = (high / "process.py").read_text().split("x=pan(")[0]
        ns = {"__name__": "electric"}
        cwd = Path.cwd()
        sys.path.insert(0, str(session))
        try:
            os.chdir(work)
            exec(compile(source, "process.py", "exec"), ns)
        finally:
            os.chdir(cwd)
    np.save(out / "electric-dry.npy", ns["new"])
    print("electric dry", ns["new"].shape, round(float(ns["new"].std()), 5), flush=True)


if __name__ == "__main__":
    main()
