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
