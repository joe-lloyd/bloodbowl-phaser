import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

RATE = 44100
OS = 2 * RATE
BEAT = 60 / 128
DEST = Path(__file__).resolve().parents[2] / "music/strudel/audio/voltage"
PITCHES = {"f1": 29, "g#1": 32, "b1": 35, "d2": 38, "f2": 41}
TAU = np.pi * 2


def clock(seconds):
    return np.arange(2 * round(seconds * RATE)) / OS


def tone(cycles):
    return np.sin(TAU * cycles)


def phase(frequency):
    return np.cumsum(frequency) / OS


def band(x, lo, hi):
    return sosfilt(butter(3, [lo, hi], btype="bandpass", fs=OS, output="sos"), x)


def grit(t, seed):
    return np.random.default_rng(seed).standard_normal(len(t))


def fade(t, attack, release):
    return np.minimum(t / attack, 1) * np.minimum((t[-1] - t) / release, 1)


def piston():
    t = clock(.317)
    p = phase(43.65 + 104 * np.exp(-t * 39) + 1710 * np.exp(-t * 540))
    core = tone(p + .075 * tone(2 * p) * np.exp(-t * 8))
    knock = band(grit(t, 12), 1600, 9600) * np.exp(-t * 165)
    crack = tone(3.018 * p + .34 * tone(5.1 * p)) * np.exp(-t * 29)
    x = (1.24 * core + .84 * crack + .5 * tone(p * 2.003)) * np.exp(-t * 10.1) + 1.62 * knock
    return np.tanh(x * 1.58) * fade(t, .0003, .102)


def fracture():
    t = clock(.335)
    p = phase(188 + 377 * np.exp(-t * 92))
    grit1 = band(grit(t, 38), 1080, 14700)
    burst = sum(np.exp(-np.abs(t - offset) * 339) for offset in [0, .009, .014, .025])
    body = tone(p + .07 * tone(p * 2.77)) * 1.6 * np.exp(-t * 19)
    metal = tone(2.31 * p + .15 * tone(9.71 * p)) * np.exp(-t * 32)
    snap = grit1 * (burst + 1.21 * np.exp(-t * 12)) + .55 * metal
    return np.tanh(1.54 * (body + snap)) * fade(t, .00025, .075)


def foil(decay):
    t = clock(3.75 / decay)
    sidebands = sum(np.sign(tone(f * t)) for f in [373, 585, 823, 1047, 1522, 1991])
    wire = band(np.tanh(sidebands) + .36 * grit(t, decay), 6120, 14300)
    return np.tanh(wire * 2.5) * np.exp(-decay * t) * fade(t, .0003, .012)


def rivet():
    t = clock(.121)
    x = tone(883 * t + .5 * tone(1187 * t) * np.exp(-t * 41))
    return np.tanh(2.2 * x) * np.exp(-t * 38)


def ratchet():
    t = clock(BEAT * .75)
    p = phase(28 + 185 * (1 - t / t[-1]) ** 2)
    contact = tone(p % 1 * 6.32) * np.exp(-5 * (p % 1))
    scrape = band(grit(t, 77), 1720, 8900) * (.5 + .5 * tone(p)) ** 4
    return np.tanh(contact * 2.2 + scrape) * fade(t, .002, .1)


def crush(f):
    t = clock(BEAT * 2.6)
    p = phase(f * (1 + .35 * np.exp(-t * 139)))
    teeth = .15 * tone(2 * p + .04 * tone(.72 * t))
    edge = tone(3 * p + teeth + .08 * tone(11 * p) * np.exp(-8 * t))
    sub = tone(p) + .49 * tone(2 * p) - .21 * tone(3 * p)
    growl = np.tanh(3.8 * (sub + .51 * edge + .22 * tone(7.03 * p)))
    grit1 = band(growl, 184, 4900) * (.58 + .53 * np.exp(-t * 12))
    return (.65 * np.tanh(sub * 1.5) + grit1 + .21 * edge) * fade(t, .003, .13)


def jaw(f):
    t = clock(BEAT * 2.1)
    p = phase(f * (1 + .056 * np.exp(-t * 44) - .017 * t))
    aperture = .06 + .94 * np.exp(-t * 6) + .65 * np.exp(-((t - .31) / .062) ** 2)
    sync = (2 * p) % 1
    formant = tone(sync * (3.4 + 8.6 * aperture) + .16 * tone(sync * 3.2))
    carrier = tone(p * 2 + formant * .34 + .075 * tone(p * 13.95))
    blade = tone((p % 1) * (22 - aperture * 10)) * np.exp(-3.2 * (p % 1))
    x = np.tanh(2.7 * (.54 * carrier + .76 * formant + .6 * blade))
    return band(x, 118, 6700) * (1 - .34 * t) * fade(t, .0011, .09)


def howl(f):
    t = clock(BEAT * 3)
    lift = -6.8 * np.exp(-t * 43) + .16 * tone(6.7 * t) - 4.4 * np.maximum(0, t - .75)
    p = phase(f * 2 ** (lift / 12))
    wire = tone(p * 2.004 + .21 * tone(p * 4.989 + .17 * tone(3.5 * t)))
    reed = tone(p + .16 * wire) + .42 * tone(p * .994) + .32 * wire
    x = np.tanh(2.6 * reed) + .24 * tone(p * 3.015 + .29 * wire)
    return band(x, 185, 5150) * np.exp(-.59 * t) * fade(t, .009, .15)


def relay(f):
    t = clock(.421)
    p = phase(f * (1 + 3.8 * np.exp(-t * 156)))
    clocked = np.floor((p * 12) % 9) / 9
    x = tone(p + .29 * tone(2.49 * p) * np.exp(-38 * t) + clocked * .17)
    return band(np.tanh(2.5 * x), 328, 6250) * np.exp(-10 * t) * fade(t, .0007, .085)


def corona():
    t = clock(BEAT * 8)
    f = 87.307
    chord = sum(tone(f * r * t + .19 * tone((.29 + r * .017) * t)) for r in [1, 1.004, 2, 3.002, 4.233, 6])
    splinters = np.tanh(2.4 * np.sin(chord * (1.9 + tone(.204 * t))))
    air = band(grit(t, 101), 2400, 7900) * (.3 + .3 * tone(2 * t / BEAT))
    x = band(.45 * chord + .49 * splinters, 122, 2400) + .36 * air
    return x * fade(t, .23, .42) * (.56 + .4 * (t % BEAT) / BEAT)


def runaway():
    t = clock(4 * BEAT)
    u = t / t[-1]
    p = phase(67 * 2 ** (4 * u))
    teeth = tone(p + .32 * tone(p * (1.001 + .002 * u))) * tone(1.497 * p)
    hiss = band(grit(t, 234), 1700, 11800)
    gate = .45 + .55 * tone(phase(4.27 * 2 ** (3 * u)))
    return (teeth + .54 * hiss) * gate * u ** .83 * fade(t, .18, .042)


def rewind():
    t = clock(2 * BEAT)
    u = t / t[-1]
    growl = jaw(43.654)
    audio = .74 * growl + .58 * howl(174.614)[:len(growl)]
    rate = np.interp(u, [0, .34, .62, .8, 1], [11, 42, 371, 349, 17])
    grain = phase(rate) % 1
    direction = np.where(u < .57, -1, 1)
    head = .34 - .28 * u + .014 * tone(5 * u)
    scan = head + direction * grain / rate
    shards = np.interp(scan * OS, np.arange(len(audio)), audio)
    window = np.sin(grain * np.pi) ** .6
    ring = tone(phase(rate * 1.497)) * window
    return np.tanh(shards * window * 1.8 + .52 * ring) * fade(t, .012, .073)


def shear():
    t = clock(2.9 * BEAT)
    p = phase(43.65 * 2 ** (-1.25 * t) + 534 * np.exp(-t * 71))
    surface = band(grit(t, 64), 950, 11100) * (1 + .6 * tone(7 * t))
    x = tone(p + .21 * tone(p * 2.36)) + surface + .38 * tone(8.012 * p)
    return np.tanh(2 * x) * fade(t, .0004, .11) * np.exp(-3.8 * t)


def save(name, signal):
    audio = resample_poly(band(signal, 27, 15900), 1, 2)
    audio *= fade(np.arange(len(audio)) / RATE, .0003, .004)
    file = name + ".flac"
    sf.write(DEST / file, audio * (.91 / np.max(np.abs(audio))), RATE, subtype="PCM_24")
    return [file]


def pitched(label, voice, octave):
    table = {}
    for key, midi in PITCHES.items():
        name = key[:-1] + str(int(key[-1]) + octave)
        pitch = midi + 12 * octave
        table[name] = save(f"{label}-{pitch}", voice(440 * 2 ** ((pitch - 69) / 12)))
    return table


def main():
    DEST.mkdir(parents=True, exist_ok=True)
    kit = {
        "piston": piston(), "fracture": fracture(), "foil": foil(58), "vent": foil(12),
        "rivet": rivet(), "ratchet": ratchet(), "corona": corona(), "runaway": runaway(), "shear": shear(),
        "rewind": rewind(),
    }
    bank = {"_base": "./"}
    for name, audio in kit.items():
        bank["nv" + name] = save(name, audio)
    for name, voice, octave in [("crush", crush, 0), ("jaw", jaw, 0), ("howl", howl, 2), ("relay", relay, 3)]:
        bank["nv" + name] = pitched(name, voice, octave)
    (DEST / "strudel.json").write_text(json.dumps(bank, indent=1) + "\n")


if __name__ == "__main__":
    main()
