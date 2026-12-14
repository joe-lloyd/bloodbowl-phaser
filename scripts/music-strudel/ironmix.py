"""Iron Drive's mix: the constants the Strudel song needs, and a check against the game's stems.

    /tmp/scoreenv/bin/python ironmix.py ~/Music/IronDrive/Overtime/session capture/ check

`check` rebuilds the three game stems (public/assets/sounds/iron-drive/*-layered.mp3)
from the captured parts with the layout below and prints how closely each matches.

Layout, from rifftry/layers/master.py and the scripts before it:

    keys group  = keys and pad -> room 1.85 s -> swapped 0.3 s echo -> tanh
    old group   = old kit and guitar -> room 1.08 s -> tanh
    lead        = chip * hook + industrial * tone + electric * high
    menu layer  = sub, pulse, keys group, old group, chug, lead -> room -> tanh
    drive layer = kit, old group, chug, lead -> room -> tanh
    final layer = blast, sub, lead -> room -> tanh
"""

import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

R = 44100
N = round(R * 76.8)
GAME = Path(__file__).resolve().parents[2] / "public/assets/sounds/iron-drive"
LAYERS = ("lanterns", "rush", "overtime")
KEYS = {"d": 1.85, "wet": .32, "echo": .3, "echo_gain": .185, "level": .115, "out": .86}
OLD = {"d": 1.08, "wet": .109, "level": .147, "out": .88, "guitar": .82}
ROOM = {"d": 1.08, "wet": .109, "out": .88}
CHIP_ECHO = {"seconds": .3, "gain": .206}
INDUSTRIAL_TAPS = {"band": (510, 3650), "taps": [(.2, .154, "swap"), (.4, .078, "same"), (.011, .16, "LL"), (.016, .16, "RR")]}
ELECTRIC_TAPS = {"band": (420, 3900), "taps": [(.3, .214, "swap"), (.6, .086, "same"), (.015, .115, "RL"), (.022, .122, "LR")]}
ELECTRIC_ROOM = {"d": .91, "wet": .074}
ELECTRIC_PANS = (-.08, .34)
RIDE_TOLERANCE = .01
TILT = {"industrial": (1.23, .77), "electric": (.78, 1.22)}


def load(path):
    return dict(np.load(path, allow_pickle=True))


def mp3(path):
    return sf.read(path)[0]


def convolve(x, ir, wet, loop=True):
    y = x.copy()
    for c in range(2):
        z = signal.oaconvolve(x[:, c], ir[:, c]) * wet
        y[:, c] += z[:len(y)]
        if loop:
            y[:len(ir) - 1, c] += z[len(y):]
    return y


def drive(x, level, out, scale=None):
    scale = np.std(x) if scale is None else scale
    return out * np.tanh(x * level / out / scale)


def swap_echo(x, seconds, gain):
    return x + np.roll(x[:, ::-1], round(seconds * R), axis=0) * gain


def band(x, low, high):
    return signal.sosfilt(signal.butter(2, [low, high], fs=R, btype="band", output="sos"), x, axis=0)


def taps(x, spec):
    y = band(x, *spec["band"])
    out = x.copy()
    for seconds, gain, route in spec["taps"]:
        d = np.roll(y, round(R * seconds), axis=0)
        if route == "swap":
            out += d[:, ::-1] * gain
        elif route == "same":
            out += d * gain
        else:
            out[:, "LR".index(route[1])] += d[:, "LR".index(route[0])] * gain
    return out


def pan(x, p):
    return np.outer(x, np.sqrt([1 - p, 1 + p]))


def electric_bus(dry, chart):
    x = pan(dry[:, 0], ELECTRIC_PANS[0]) + pan(dry[:, 1], ELECTRIC_PANS[1])
    x = x * windows(chart, "electric", ramps=False)[:, None]
    return convolve(taps(x, ELECTRIC_TAPS), impulse(np.random.default_rng(815).bit_generator.state, ELECTRIC_ROOM["d"]), ELECTRIC_ROOM["wet"])


def impulse(state, d):
    sys.path.insert(0, str(SESSION))
    import strike
    rng = np.random.default_rng()
    rng.bit_generator.state = state
    t = strike.time(d)
    out = []
    for _ in range(2):
        x = strike.filt(rng.normal(size=len(t)), [220, 7400])
        ir = x / max(1e-8, abs(x).max()) * strike.env(t, .022, d / 6)
        out.append(ir / np.linalg.norm(ir))
    return np.stack(out, axis=1)


def windows(chart, voice, ramps=True):
    out = np.zeros(N)
    for a, b in chart[voice]:
        x = out[round(R * a):round(R * b)]
        x[:] = 1
        if ramps:
            trim, release = round(.0011 * R), round(.019 * R)
            x[:trim] = np.sin(np.linspace(0, np.pi / 2, trim)) ** 2
            x[-release:] = np.cos(np.linspace(0, np.pi / 2, release)) ** 2
    return out


def ride(chart, voice):
    level = windows(chart, voice, ramps=False)
    return signal.fftconvolve(level, signal.windows.hann(5293) / 2646, mode="same").clip(0, 1)


def rides(chart):
    a, b = ride(chart, "electric"), ride(chart, "industrial")
    return {"chip": 1 - .205 * b - .46 * a + .18 * a * b, "industrial": .74 - .325 * a, "electric": .96 + .047 * b}


def window_gains(chart, lead, ref, hook, parts):
    columns, names = [], []
    for voice, x in parts.items():
        gate = windows(chart, voice)[:, None] * rides(chart)[voice][:, None] * np.sqrt(TILT[voice])
        for k, (a, b) in enumerate(chart[voice]):
            mask = np.zeros((N, 1))
            mask[round(R * a):round(R * b)] = 1
            columns.append((x * gate * mask).ravel())
            names.append((voice, k))
    target = (lead - ref * hook[:, None]).ravel()
    m = np.stack(columns, axis=1)
    gains, *_ = np.linalg.lstsq(m.T @ m, m.T @ target, rcond=None)
    residual = target - m @ gains
    gains_by_voice = {}
    for (voice, k), g in zip(names, gains):
        gains_by_voice.setdefault(voice, []).append(float(g))
    return gains_by_voice, float(residual.std() / lead.std())


def constants(capture):
    rifftry = SESSION / "rifftry"
    iron = load(capture / "iron-buffers.npz")
    chart = json.loads((rifftry / "layers/chart.json").read_text())
    chip = np.load(rifftry / "high/chip.npy")
    lead = np.load(rifftry / "layers/lead.npy")
    ref = chip / chip.std()
    hook = rides(chart)["chip"]
    parts = {voice: np.load(rifftry / f"layers/{voice}.npy") for voice in ("industrial", "electric")}
    gains, residual = window_gains(chart, lead, ref, hook, parts)
    keys_mp3, old_mp3 = mp3("/tmp/drive2/lanterns.mp3"), mp3("/tmp/drive2/rush.mp3")
    sigma = {name: float(np.std(x)) for name, x in iron.items() if not name.startswith("made")}
    sigma.update(keys=float(np.std(keys_mp3)), old=float(np.std(old_mp3)), chip=float(chip.std()))
    layers = {}
    for name in LAYERS:
        scale, level, vol = np.load(rifftry / f"high/{name}-scale.npy")
        layers[name] = {"scale": float(scale), "level": float(level), "vol": float(vol)}
    return {"sigma": sigma, "layers": layers, "window_gains": gains, "lead_residual": residual, "chart": chart}


def weights(c):
    s = c["sigma"]
    return {
        "lanterns": {"sub": .64 / s["sub"], "pulse": .51 / s["pulse"], "keys": .58 / s["keys"], "old": .49 / s["old"], "chug": 1 / s["gtr"], "lead": c["layers"]["lanterns"]["vol"]},
        "rush": {"kit": 1 / s["kit"], "old": .56 / s["old"], "chug": .38 / s["gtr"], "lead": c["layers"]["rush"]["vol"]},
        "overtime": {"blast": 1 / s["blast"], "sub": .25 / s["sub"], "lead": c["layers"]["overtime"]["vol"]},
    }


def check(capture):
    c = constants(capture)
    print("lead rebuilt from its voices, residual", round(c["lead_residual"], 6))
    dry = np.load(capture / "electric-dry.npy")
    saved = np.load(SESSION / "rifftry/layers/electric.npy")
    print("electric bus vs layers/electric.npy, max diff", np.abs(electric_bus(dry, c["chart"]) - saved).max(), "of", abs(saved).max())
    rifftry = SESSION / "rifftry"
    strike, metal, iron = (load(capture / f"{w}-buffers.npz") for w in ("strike", "metal", "iron"))
    rooms = {w: load(capture / f"{w}-rooms.npz") for w in ("strike", "metal")}
    keys = swap_echo(convolve(strike["base"], rooms["strike"]["room0"], KEYS["wet"]), KEYS["echo"], KEYS["echo_gain"])
    keys = drive(keys, KEYS["level"], KEYS["out"])
    print("keys group vs strike's own render", np.abs(keys - strike["made_lanterns"]).max())
    old = metal["kit"] / np.std(metal["kit"]) + metal["gtr"] * OLD["guitar"] / np.std(metal["gtr"])
    old = drive(convolve(old, rooms["metal"]["room0"], OLD["wet"]), OLD["level"], OLD["out"])
    print("old group vs drive-metal's own render", np.abs(old - metal["made_rush"]).max())
    parts = {name: iron[name] for name in ("sub", "pulse", "kit", "blast")}
    parts.update(keys=mp3("/tmp/drive2/lanterns.mp3"), old=mp3("/tmp/drive2/rush.mp3"), chug=np.load(rifftry / "chug/chug.npy"), lead=np.load(rifftry / "layers/lead.npy"))
    for name, w in weights(c).items():
        bed = sum(parts[k] * g for k, g in w.items())
        state = np.load(rifftry / f"high/{name}-rng.npy", allow_pickle=True).item()
        stage = convolve(bed, impulse(state, ROOM["d"]), ROOM["wet"])
        layer = drive(stage, c["layers"][name]["level"], ROOM["out"], c["layers"][name]["scale"])
        game = mp3(GAME / f"{name}-layered.mp3")
        n = min(len(game), len(layer))
        corr = np.corrcoef(layer[:n].ravel(), game[:n].ravel())[0, 1]
        print(name, "corr", round(corr, 5), "rms", round(float(layer.std()), 4), round(float(game.std()), 4), "max diff", round(float(np.abs(layer[:n] - game[:n]).max()), 4))
    return c


def simplified(curve, tolerance):
    moving = np.flatnonzero(np.abs(np.diff(curve)) > 1e-12)
    points = [(0, curve[0])]
    if len(moving):
        for run in np.split(moving, np.flatnonzero(np.diff(moving) > 1) + 1):
            a, b = int(run[0]), int(run[-1]) + 1
            keep = {a, b}
            stack = [(a, b)]
            while stack:
                lo, hi = stack.pop()
                if hi - lo < 2:
                    continue
                inner = np.arange(lo + 1, hi)
                line = curve[lo] + (curve[hi] - curve[lo]) * (inner - lo) / (hi - lo)
                error = np.abs(curve[lo + 1:hi] - line)
                i = int(np.argmax(error))
                if error[i] > tolerance:
                    keep.add(lo + 1 + i)
                    stack += [(lo, lo + 1 + i), (lo + 1 + i, hi)]
            points += [(k, curve[k]) for k in sorted(keep)]
    points.append((len(curve) - 1, curve[-1]))
    return [[round(k / R, 5), float(f"{g:.5g}")] for k, g in points]


def ride_curves(c):
    chart = c["chart"]
    curves = rides(chart)
    out = {"chip": curves["chip"]}
    for voice in ("industrial", "electric"):
        gains = np.zeros(N)
        for (a, b), g in zip(chart[voice], c["window_gains"][voice]):
            gains[round(R * a):round(R * b)] = g
        out[voice] = gains * windows(chart, voice) * curves[voice]
        out[f"{voice}_select"] = windows(chart, voice, ramps=False)
    return {name: simplified(curve, RIDE_TOLERANCE * np.abs(curve).max()) for name, curve in out.items()}


def stage_numbers(capture):
    c = constants(capture)
    strike, metal = load(capture / "strike-buffers.npz"), load(capture / "metal-buffers.npz")
    rooms = {w: load(capture / f"{w}-rooms.npz") for w in ("strike", "metal")}
    keys = swap_echo(convolve(strike["base"], rooms["strike"]["room0"], KEYS["wet"]), KEYS["echo"], KEYS["echo_gain"])
    old = metal["kit"] / np.std(metal["kit"]) + metal["gtr"] * OLD["guitar"] / np.std(metal["gtr"])
    old = convolve(old, rooms["metal"]["room0"], OLD["wet"])
    s = c["sigma"]
    return {
        "keys_drive": KEYS["level"] / KEYS["out"] / float(np.std(keys)),
        "old_drive": OLD["level"] / OLD["out"] / float(np.std(old)),
        "old_kit": 1 / float(np.std(metal["kit"])),
        "old_guitar": OLD["guitar"] / float(np.std(metal["gtr"])),
        "chip": 1 / s["chip"],
        "layers": {name: {"weights": w, "drive": c["layers"][name]["level"] / ROOM["out"] / c["layers"][name]["scale"]} for name, w in weights(c).items()},
        "rides": ride_curves(c),
    }


SESSION = Path(sys.argv[1]).expanduser() if len(sys.argv) > 1 else Path("~/Music/IronDrive/Overtime/session").expanduser()

if __name__ == "__main__":
    if sys.argv[3] == "check":
        check(Path(sys.argv[2]))
