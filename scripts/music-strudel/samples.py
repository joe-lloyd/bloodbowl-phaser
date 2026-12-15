"""Export the composer's swell, drop and chirp effects as a Strudel sample folder.

Every instrument now plays from the Overtime pack in Strudel Desk. The effect
lanes of the four Overtime songs still play these samples.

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
class Folder:
    def __init__(self, root):
        self.root = root
        sample_map = root / "strudel.json"
        self.map = json.loads(sample_map.read_text()) if sample_map.exists() else {"_base": "./"}
        self.levels = {}
        self.pending = {}

    def queue(self, family, sound, name, audio):
        audio = np.asarray(audio, "f")
        name = f"{name}.{hashlib.sha1(audio.tobytes()).hexdigest()[:6]}"
        self.pending.setdefault(family, []).append((sound, name, audio))
        return f"{sound}/{name}.flac"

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
    export_effects(folder, tones)
    folder.save()
    print(f"{len(folder.map) - 1} sounds -> {out}")


if __name__ == "__main__":
    main()
