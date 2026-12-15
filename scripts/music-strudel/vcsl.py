"""Add recordings from the Versilian Community Sample Library to the song samples.

VCSL is CC0 (https://github.com/sgossner/VCSL). Sewer's didgeridoo and Beach's
ocean drum come from it.

    python vcsl.py ../../music/strudel/audio

Downloads each recording, trims it, fades both ends, scales its peak to -1 dBFS,
writes it as 24-bit FLAC named by a hash of its audio, and adds it to
strudel.json next to the existing sounds.
"""

import hashlib
import io
import json
import sys
import urllib.request
from pathlib import Path
from urllib.parse import quote

import numpy as np
import soundfile as sf

VCSL = "https://raw.githubusercontent.com/sgossner/VCSL/master/"
DIDGE = "Aerophones/Lip Aerophones/Didgeridoo/"
OCEAN = "Membranophones/Other Membranophones/Ocean Drum/"
PEAK = 10 ** (-1 / 20)

SOUNDS = {
    "didge": {"key": "c#2", "takes": [(DIDGE + "Didgeridoo1_Sus2_Main.wav", 0.2, 12.0), (DIDGE + "Didgeridoo1_Sus3_Main.wav", 0.2, 9.6)]},
    "didge_toot": {"takes": [(DIDGE + "Didgeridoo1_Short1_Main_rr2.wav", 0, None)]},
    "didge_bark": {"takes": [(DIDGE + "Didgeridoo1_Bark1_Main_rr3.wav", 0, None), (DIDGE + "Didgeridoo1_BarkDown2_Main.wav", 0, None)]},
    "didge_tap": {"takes": [(DIDGE + "Didgeridoo1_Tap1_Main_rr16.wav", 0, None)]},
    "ocean": {"takes": [(OCEAN + "OceanDrum_Sus_1_Mid.wav", 0.4, 12.4)]},
}


def fetch(path):
    with urllib.request.urlopen(VCSL + quote(path)) as response:
        return sf.read(io.BytesIO(response.read()), always_2d=True)


def trimmed(path, start, end):
    audio, rate = fetch(path)
    if rate != 44100:
        raise SystemExit(f"{path} is {rate} Hz, expected 44100")
    piece = audio[int(start * rate): None if end is None else int(end * rate)]
    fade = min(len(piece) // 4, int(0.03 * rate))
    ramp = np.linspace(0, 1, fade)[:, None]
    piece[:fade] *= ramp
    piece[-fade:] *= ramp[::-1]
    return piece * (PEAK / np.max(np.abs(piece)))


def write(root, sound, audio):
    name = f"{sound}.{hashlib.sha1(audio.astype('f').tobytes()).hexdigest()[:6]}"
    (root / sound).mkdir(parents=True, exist_ok=True)
    sf.write(root / sound / f"{name}.flac", audio, 44100, subtype="PCM_24")
    return f"{sound}/{name}.flac"


def main():
    root = Path(sys.argv[1]).resolve()
    sample_map = json.loads((root / "strudel.json").read_text())
    for sound, spec in SOUNDS.items():
        for old in (root / sound).glob("*.flac") if (root / sound).exists() else []:
            old.unlink()
        files = [write(root, sound, trimmed(*take)) for take in spec["takes"]]
        sample_map[sound] = {spec["key"]: files} if "key" in spec else files
        print(sound, len(files))
    (root / "strudel.json").write_text(json.dumps(sample_map, indent=1) + "\n")


if __name__ == "__main__":
    main()
