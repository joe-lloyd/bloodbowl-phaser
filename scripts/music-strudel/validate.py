"""Check each edition's recorded notes against the stems that edition rendered.

    python validate.py ~/Music/IronDrive/Overtime 0 events.json first=masters fourth=fourth/parts
"""

import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

QUIET = .003


def step_energy(path):
    audio = sf.read(path, dtype="float32")[0]
    size = len(audio) / 1024
    return np.array([np.sqrt(np.mean(audio[int(i * size):int((i + 1) * size)] ** 2)) for i in range(1024)])


def coverage(events, bus):
    cover, onset = np.zeros(1024, bool), np.zeros(1024, bool)
    for e in events:
        if e["bus"] != bus or e["gain"] <= .01:
            continue
        for s in range(int(np.floor(e["t"])), int(np.ceil(e["t"] + e["len"]))):
            cover[s % 1024] = True
        onset[int(round(e["t"])) % 1024] = True
    return cover, onset


def check(events, folder, song):
    rows = []
    for path in sorted(Path(folder).glob(f"{song}-*.wav")):
        bus = path.stem.split("-", 1)[1]
        energy = step_energy(path)
        floor = max(energy.max(), 1e-9) * QUIET
        cover, onset = coverage(events, bus)
        active = energy > floor
        rows.append((bus, int(active.sum()), int((active & ~cover).sum()), int(onset.sum()), int((onset & ~active).sum())))
    return rows


def main():
    root, song, events_path = Path(sys.argv[1]).expanduser(), int(sys.argv[2]), Path(sys.argv[3])
    editions = json.loads(events_path.with_suffix(".editions.json").read_text())
    for pair in sys.argv[4:]:
        name, folder = pair.split("=")
        print(f"== {name} vs {folder}")
        for bus, active, missing, onsets, silent in check(editions[name], root / folder, song):
            flag = "  <--" if missing > 8 or silent > 8 else ""
            print(f"{bus:8s} active {active:4d}  uncovered {missing:3d}  onsets {onsets:4d}  silent {silent:3d}{flag}")


if __name__ == "__main__":
    main()
