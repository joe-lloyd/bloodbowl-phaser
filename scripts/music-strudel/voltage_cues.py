import json
from functools import cache

import numpy as np
import soundfile as sf

from voltage import BEAT, DEST, PITCHES, RATE

OUT = DEST.parents[3] / "public/assets/sounds/negative-voltage"
UNIT = RATE * BEAT / 4
ROOTS = [
    "0000", "0010", "0000", "de00", "0000",
    "0060", "0000", "0000", "0010", "01de",
    "de00", "de00", "de00", "de00", "0000",
    "0000", "0000", "de00", "0000", "0000",
]
SHIFTS = {"0": 0, "1": 1, "6": 6, "d": -4, "e": -2}
BARS = [SHIFTS[root] for block in ROOTS for root in block]
PLAYS = {
    "blockImpact": (1, "piston", [(0, 0), (2, 1)]),
    "knockdown": (2, "fracture", [(0, 7), (3, 6), (6, 0)]),
    "koInjury": (4, "shear", [(0, 12), (3, 7), (6, 6), (8, 1), (12, 0)]),
    "sendOff": (4, "rivet", [(0, 6), (2, 6), (4, 6), (9, 1), (12, 0)]),
    "turnoverWhistle": (3, "vent", [(0, 12), (4, 6), (6, 1), (8, 0)]),
    "pass": (2, "foil", [(0, 0), (2, 1), (3, 6), (4, 7), (6, 12)]),
    "touchdown": (8, "shear", [(0, 0), (3, 0), (6, 1), (11, 7), (14, 6), (15, 1),
                               (16, 0), (19, 7), (22, 8), (24, 12), (28, 12)]),
    "endOfHalf": (4, None, [(0, 12), (4, 12), (8, 7), (11, 6), (14, 0)]),
    "fullTime": (8, None, [(0, 0), (3, 0), (6, 1), (11, 7), (14, 6), (15, 1),
                           (16, 0), (20, 12), (24, 12)]),
    "kickoff": (4, "ratchet", [(0, 0), (3, 1), (6, 6), (9, 7), (12, 12)]),
    "interception": (3, "fracture", [(0, 7), (2, 6), (3, 1), (6, 0), (8, 12)]),
    "pushback": (4, "piston", [(0, 1), (3, 0), (6, 1), (9, 0), (12, 6), (14, 1)]),
}


def sample(label, semitones):
    if semitones is None:
        return sf.read(DEST / (label + ".flac"))[0]
    octave = {"crush": 0, "jaw": 0, "howl": 2, "relay": 3}[label]
    target = 29 + semitones
    nearest = min(PITCHES.values(), key=lambda key: abs(target - key))
    x, _ = sf.read(DEST / f"{label}-{nearest + 12 * octave}.flac")
    return np.interp(np.arange(0, len(x), 2 ** ((target - nearest) / 12)), np.arange(len(x)), x)


def encode():
    clips, notes = [], {}
    cursor = 0

    @cache
    def add(label, delta=None):
        nonlocal cursor
        x = sample(label, delta)
        start = cursor
        clips.extend([x, np.zeros(1102)])
        cursor += len(x) + 1102
        return start, len(x)

    def phrase(spec, first):
        beats, _, melody = spec
        line = []

        def hit(sound, timing, level):
            pos, duration = timing
            start, size = add(*sound)
            left, right = level
            row = start, round(pos * UNIT), min(size, round(duration * UNIT)), left, right
            line.append(notes.setdefault(row, len(notes)))

        for pos in range(0, beats * 4, 4):
            hit(("piston",), (pos, 3), (.64, .64))
            if pos % 8:
                hit(("fracture",), (pos, 2), (.48, .52))
            hit(("foil",), (pos + 2, 1), (.31, .21))
        for (pos, interval), (end, _) in zip(melody, [*melody[1:], (beats * 4, 0)]):
            root = BARS[((first * 4 + pos) // 16) % len(BARS)]
            timing = pos, end - pos
            hit(("crush", root), timing, (.61, .61))
            hit(("jaw", root + interval), timing, (.47, .36))
            voice = "howl" if end - pos >= 3 else "relay"
            hit((voice, root + interval), timing, (.28, .42))
        return line

    plays = {}
    for name, spec in PLAYS.items():
        beats, effect, _ = spec
        by_beat = [phrase(spec, i) for i in range(len(BARS) * 4)]
        plays[name] = dict(beats=beats, effect=add(effect) if effect else [0, 0], byBeat=by_beat)
    return np.concatenate(clips), dict(notes=list(notes), plays=plays)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    audio, book = encode()
    path = OUT / "plays.mp3"
    sf.write(path, np.column_stack([audio, audio]), RATE, compression_level=.28, bitrate_mode="VARIABLE")
    if sf.info(path).frames != len(audio):
        raise ValueError("MP3 encoder did not preserve cue offsets")
    (OUT / "plays.json").write_text(json.dumps(book, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
