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
python3 iron.py $OT/session /tmp/iron.json
python samples.py $OT ../../music/strudel/audio
python mixing.py $OT mixes.json
python3 generate.py /tmp/0.json ../../music/strudel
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
- `iron.py` writes Iron Drive's notes from its score.
- `samples.py` exports the composer's recordings as the Strudel sample folder.
- `mixing.py` runs each song's final mix on its multitracks and records the
  numbers a live mix cannot measure ahead of time: each bus's loudness before
  and after colour, each layer's level and the final level.
- `generate.py` writes the songs. `layout.py` groups notes into lanes by the
  composer line that played them. `pack.py` gives the Overtime songs' lanes
  their Overtime pack sounds, and `sounds.py` holds Iron Drive's.
  `mixstage.py` routes lanes to buses and writes each song's mix settings.
