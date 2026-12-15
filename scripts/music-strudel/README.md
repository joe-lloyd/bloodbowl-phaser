# Overtime composer to Strudel

These scripts turned the Python soundtrack composer in
`~/Music/IronDrive/Overtime` into the Strudel songs in `music/strudel/`.
After that conversion, the Strudel files are the source to edit.

Run the extraction, sample and validation scripts with the composer's Python
environment, which needs numpy, scipy, soundfile and pyloudnorm. The
generator needs only the Python standard library.

```sh
OT=~/Music/IronDrive/Overtime
python extract.py $OT 0 /tmp/0.json            # 0, 2, 3 or 4
python validate.py $OT 0 /tmp/0.json fourth=fourth/parts
python samples.py $OT ../../music/strudel/audio
python mixing.py $OT mixes.json
python3 generate.py /tmp/0.json ../../music/strudel
python ironcapture.py $OT/session /tmp/iron
python ironmix.py $OT/session /tmp/iron check
python ironsong.py $OT/session /tmp/iron ../../music/strudel
```

- `extract.py` runs the composer with audio rendering stubbed out and records
  every note it places. Each song was written in takes. A take loads the
  previous take's stems, mutes or copies bars, adds notes and splices bar
  regions over the older audio. `chains.json` lists each song's takes and the
  stem edits the composer made by hand, and the script replays them on note
  lists.
- `validate.py` compares a take's notes with the stems that take rendered. It
  flags any stem with sound where no note plays, or a note where the stem is
  silent. Swells start silent, so the `air` stem always shows a few.
- `samples.py` exports the composer's swell, drop and chirp effects as the
  Strudel sample folder.
- `mixing.py` runs each song's final mix on its multitracks and records the
  numbers a live mix cannot measure ahead of time: each bus's loudness before
  and after colour, each layer's level and the final level.
- `generate.py` writes the songs. `layout.py` groups notes into lanes by the
  composer line that played them. `pack.py` gives the Overtime songs' lanes
  their Overtime pack sounds. `mixstage.py` routes lanes to buses and writes
  each song's mix settings.

Iron Drive came from an older composer in `session/`, built in three
generations of scripts, so it has its own three:

- `ironcapture.py` runs `strike.py`, `drive-metal.py` and `iron-score.py`
  with a recorder on `put`. It saves every note with the instrument call that
  made it, checks that the notes rebuild each script's buffers exactly, and
  replays the lead guitar's amp re-recording.
- `ironmix.py` holds the layout that turned those parts into the game's three
  stems. `check` rebuilds the stems from the captured parts and prints how
  closely they match the game's MP3s (0.997 to 0.999 correlation; MP3
  encoding is the rest). It also works out the song's bus levels and gain
  rides.
- `ironsong.py` writes `iron-drive.js`: one lane per part, on the Overtime
  pack's `iron_` sounds, and the `overtime.stage(...)` mix.

## Negative Voltage

The current score renders the metal mix. The Music and Sound Test pages
also play the original electronic recording from `d320c86b6` and the drone mix
from `6be2083cc`. Each has its own three layers and waveform. All three
recordings use the same 80 bars, 128 BPM and cue bank in `negative-voltage/`.

The score in `music/strudel/negative-voltage.js` uses the Overtime pack
for the guitars and `music/strudel/audio/voltage/` for the other parts,
including the picked bass, both kick pedals and bells. To change the synthesis, edit
`scripts/music-strudel/voltage.py`. From the repository root, with NumPy,
SciPy and SoundFile installed, rebuild the bank and its match cues with

```sh
python scripts/music-strudel/voltage.py
python scripts/music-strudel/voltage_cues.py
```

The cue script follows the bass roots in four-bar groups. If you change
the form or transpose a section, update `ROOTS` to match. To render just
the standalone mix, use `--song negative-voltage --stems song` below.

## From Strudel to the game

The Strudel songs are the source of the game's music. These scripts render
them and encode the MP3s in `public/assets/sounds/`:

```sh
heavy browser node scripts/music-strudel/bounce.mjs --desk <strudel-desk checkout> \
  --song cathedral-end,pinball-wizardry,mirage-engine,red-card-requiem,iron-drive,petal-slipstream,slag-and-thunder,hollow-moon,tuskhold-march,last-orders,low-tide-larceny,copper-serpent,negative-voltage \
  --out /tmp/stems
python stems.py /tmp/stems ../../public/assets/sounds "ssh hasaki"
python vcsl.py ../../music/strudel/audio
```

- `bounce.mjs` builds the Overtime pack and a bounce page from the Strudel Desk
  checkout, then serves them with this folder's songs. It opens the page in
  Chromium and renders each song once per layer: menu, drive and final. It
  replaces the song's `SCENES` table so only that layer sounds. It plays the
  last 8 bars first, so reverb and echo tails wrap into the start and the stem
  loops cleanly. It trims the mix's limiter and EQ delay, so beats land on the
  grid as the composer's stems did. `--stems song` renders the full mix.
- `stems.py` fades the first and last millisecond to zero so different sample
  takes at the loop boundary don't click. It matches the previous MP3's RMS
  level and encodes with LAME through ffmpeg, on hasaki in the command above.
- `vcsl.py` fetches the ocean drum recording from the Versilian Community
  Sample Library (CC0), trims it and adds it to the sample map.
