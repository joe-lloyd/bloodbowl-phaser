"""Export the Overtime composer's own sounds as a Strudel sample folder.

    python samples.py ~/Music/IronDrive/Overtime ../../music/strudel/audio

Writes one folder per sound, a strudel.json sample map, and levels.json with the
factor each sound was scaled by to fit under full scale.
"""

import hashlib
import importlib
import json
import os
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

R = 44100
PITCH_CLASSES = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"]
DRUMS = {"k": "powerkick", "s": "powersnare", "g": "snare", "h": "hat", "o": "halfhat", "r": "ride", "b": "ridebell", "c": "crash", "a": "crash2", "z": "china", "1": "tomhi", "2": "tommid", "3": "tomlow"}
GUITAR_RANGE = range(23, 43)
BASS_RANGE = range(21, 51)


def note_name(midi):
    return f"{PITCH_CLASSES[midi % 12]}{midi // 12 - 1}"


class Folder:
    def __init__(self, root):
        self.root = root
        self.map = {"_base": "./"}
        self.levels = {}
        self.pending = {}

    def queue(self, family, sound, name, audio):
        audio = np.asarray(audio, "f")
        name = f"{name}.{hashlib.sha1(audio.tobytes()).hexdigest()[:6]}"
        self.pending.setdefault(family, []).append((sound, name, audio))
        return f"{sound}/{name}.flac"

    def pitched(self, sound, midi, takes):
        files = [self.queue(sound, sound, f"{midi}-{i}", take) for i, take in enumerate(takes)]
        self.map.setdefault(sound, {})[note_name(midi)] = files

    def single(self, sound, audio, family=None):
        self.map[sound] = [self.queue(family or sound, sound, sound, audio)]

    def flush(self):
        for items in self.pending.values():
            scale = .89 / max(float(np.max(np.abs(a))) for _, _, a in items)
            for sound, name, audio in items:
                (self.root / sound).mkdir(parents=True, exist_ok=True)
                sf.write(self.root / sound / f"{name}.flac", audio * scale, R, subtype="PCM_16")
                self.levels[sound] = scale

    def save(self):
        self.flush()
        (self.root / "strudel.json").write_text(json.dumps(self.map, indent=1) + "\n")
        (Path(__file__).resolve().parent / "levels.json").write_text(json.dumps(self.levels, indent=1, sort_keys=True) + "\n")


GATES = {
    "bassvi_palm": (.28, .0013, .021, 5.3),
    "bassvi_ring": (1.065, .0013, .021, .67),
    "chug": (.194, .0014, .024, 4.25),
    "chughold": (1.05, .0014, .034, 2.35),
    "leadgtr": (None, .0018, .027, .94),
}
TAIL_FADE = .005


def faded(audio, release=TAIL_FADE, attack=0.0):
    t = np.arange(len(audio)) / R
    rise = np.clip(t / attack, 0, 1) if attack else 1
    return audio * rise * np.clip((t[-1] - t) / release, 0, 1)


def trim(audio, threshold=.01):
    audio = np.asarray(audio, "f")
    loud = np.nonzero(np.abs(audio) > threshold * np.max(np.abs(audio)))[0]
    return faded(audio[: loud[-1] + 1] if len(loud) else audio)


def gated(audio, sound):
    length, attack, release, rate = GATES[sound]
    audio = np.asarray(audio, "f")[: round(length * R) if length else None]
    return faded(audio, release, attack) * np.exp(-rate * np.arange(len(audio)) / R)


def export_guitars(folder, tones):
    banks = {"third/short.npz": "chug", "fourth/notes.npz": "chughold"}
    for midi in GUITAR_RANGE:
        for art in ("palm", "ring"):
            folder.pitched(f"bassvi_{art}", midi, [gated(tones.cabinet[f"{midi}-{art}-{j}"], f"bassvi_{art}") for j in range(3)])
    for path, sound in banks.items():
        bank = np.load(path)
        notes = sorted({int(k.split("-")[0]) for k in bank.keys()} & set(GUITAR_RANGE))
        for midi in notes:
            takes = sorted((int(k.split("-")[1]) for k in bank.keys() if k.startswith(f"{midi}-")))
            folder.pitched(sound, midi, [gated(bank[f"{midi}-{rr}"], sound) for rr in takes if rr in (0, 2, 4)] or [gated(bank[f"{midi}-{takes[0]}"], sound)])


def export_lead(folder):
    bank = np.load("fourth/notes.npz")
    for midi in sorted({int(k.split("-")[0]) for k in bank.keys()} - set(GUITAR_RANGE)):
        folder.pitched("leadgtr", midi, [gated(bank[f"{midi}-{accent}"], "leadgtr") for accent in (0, 1)])


def export_clean(folder, tones):
    sources = {45: "A2_s2", 48: "C3_s2", 50: "D3_s3", 52: "E3_s3", 55: "G3_s4", 59: "B3_s5", 61: "C#4_s5", 64: "E4_s6", 67: "G4_s6", 71: "B4_s6", 72: "C5_s6", 74: "D5_s6", 77: "F5_s6"}
    for midi in sources:
        folder.pitched("cleangtr", midi, [trim(tones.clean(midi, rr)) for rr in range(3)])


def export_bass(folder, tones):
    for midi in BASS_RANGE:
        folder.pitched("synthbass", midi, [tones.bass(midi, 1.5)])


def export_drums(folder, tones):
    for kind, sound in DRUMS.items():
        folder.single(sound, trim(tones.drum(kind, 2), .002), "drums")


def export_effects(folder, tones):
    t = tones.clock(1.6)
    sub = tones.wave(31 * t + 1.23 * (1 - np.exp(-43 * t)) + 3.15 * (1 - np.exp(-6 * t))) * np.exp(-t * 4) * tones.shape(t, .003, .05)
    folder.single("subdrop", sub)
    for bpm in (132, 150, 156, 168):
        z = tones.clock(6 * 15 / bpm)
        noise = np.random.default_rng(4333).normal(size=len(z))
        swell = tones.unit(tones.band(noise, [1200, 8200])) * (z / z[-1]) ** 3 * tones.shape(z, .01, .016)
        folder.single(f"swell{bpm}", swell)
        chirp_t = tones.clock(3.88 * 15 / bpm)
        folder.single(f"chirp{bpm}", tones.wave(880 * chirp_t + 440 * chirp_t * chirp_t) * tones.shape(chirp_t, .035, .01))


def main():
    root, out = Path(sys.argv[1]).expanduser(), Path(sys.argv[2]).resolve()
    os.chdir(root)
    sys.path.insert(0, str(root))
    tones = importlib.import_module("tones")
    folder = Folder(out)
    for export in (export_guitars, export_clean, export_bass, export_drums, export_effects):
        export(folder, tones)
    export_lead(folder)
    folder.save()
    print(f"{len(folder.map) - 1} sounds -> {out}")


if __name__ == "__main__":
    main()
