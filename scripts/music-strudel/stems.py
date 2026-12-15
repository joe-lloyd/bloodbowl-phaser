"""Turn bounced Strudel stems into the game's MP3s at the loudness that ships now.

    python stems.py <bounce folder> <game sounds folder> "ssh hasaki"

Reads <song>-<stem>.wav from bounce.mjs, scales each stem to the RMS of the
MP3 it replaces, and encodes it with LAME VBR quality 4 through ffmpeg, run
behind the given command prefix. ffmpeg writes to a file, not a pipe, so the
MP3 keeps the Xing and LAME header that holds its length and gapless padding. Iron Drive keeps its own file names.
"""

import io
import shlex
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

SONGS = [
    "cathedral-end", "pinball-wizardry", "mirage-engine", "red-card-requiem", "iron-drive",
    "petal-slipstream", "slag-and-thunder", "hollow-moon", "tuskhold-march", "last-orders", "low-tide-larceny",
    "copper-serpent", "negative-voltage",
]
NAMES = {"menu": "menu", "drive": "drive", "final": "pressure"}
IRON = {"menu": "lanterns-layered", "drive": "rush-layered", "final": "overtime-layered"}
FFMPEG = 'f=$(mktemp) && ffmpeg -hide_banner -loglevel error -y -f wav -i pipe:0 -codec:a libmp3lame -q:a 4 -f mp3 "$f" && cat "$f"; status=$?; rm -f "$f"; exit $status'


def rms(audio):
    return float(np.sqrt(np.mean(audio ** 2)))


def smooth_loop(audio, rate):
    frames = round(rate * 0.001)
    ramp = np.sin(np.linspace(0, np.pi / 2, frames))[:, None] ** 2
    audio[:frames] *= ramp
    audio[-frames:] *= ramp[::-1]


def encode(audio, prefix):
    wav = io.BytesIO()
    sf.write(wav, audio.astype("float32"), 44100, format="WAV", subtype="FLOAT")
    run = subprocess.run([*shlex.split(prefix), FFMPEG] if prefix else ["sh", "-c", FFMPEG], input=wav.getvalue(), capture_output=True)
    if run.returncode != 0 or not run.stdout.startswith((b"ID3", b"\xff")):
        raise SystemExit(f"encoding failed, nothing written: {run.stderr.decode(errors='replace').strip()}")
    return run.stdout


def main():
    bounces, game = Path(sys.argv[1]), Path(sys.argv[2])
    prefix = sys.argv[3] if len(sys.argv) > 3 else ""
    for song in SONGS:
        for stem, name in (IRON if song == "iron-drive" else NAMES).items():
            target = game / song / f"{name}.mp3"
            audio, rate = sf.read(bounces / f"{song}-{stem}.wav", always_2d=True)
            if rate != 44100:
                raise SystemExit(f"{song}-{stem} is {rate} Hz")
            reference, _ = sf.read(target)
            smooth_loop(audio, rate)
            gain = rms(reference) / rms(audio)
            scaled = audio * gain
            peak = float(np.max(np.abs(scaled)))
            if peak > 0.98:
                raise SystemExit(f"{song}-{stem} would peak at {peak:.2f} after a {20 * np.log10(gain):+.1f} dB match")
            target.write_bytes(encode(scaled, prefix))
            print(f"{target.relative_to(game)} {20 * np.log10(gain):+.1f} dB peak {peak:.2f}")


if __name__ == "__main__":
    main()
