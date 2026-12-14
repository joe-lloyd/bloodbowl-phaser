# Blood Bowl Sevens soundtrack in Strudel

The five game songs as Strudel code. Open this folder in Strudel Desk, or run
`strudel folder <path to this folder>`.

| Song | BPM | Bars | Source |
| --- | --- | --- | --- |
| `red-card-requiem.js` | 168 | 64 | Take 4 of the Overtime composer |
| `mirage-engine.js` | 156 | 64 | Take 8 |
| `pinball-wizardry.js` | 168 | 64 | Take 6 |
| `cathedral-end.js` | 132 | 64 | Take 6 |
| `iron-drive.js` | 150 | 48 | The original Iron Drive score |

The notes come from the Python composer that rendered the game's MP3s. Each
note in the four Overtime songs was checked against the stems that take
rendered. Iron Drive follows its score and saved note lists. Part of its
shipped mix came from older renders that no longer exist.

## How a song reads

- `FORM` lists the sections in order, four bars each. A number marks a
  repeat that changed, so `D2` is the second, different `D`.
- Each lane is one instrument part. `part({...})` gives the notes for each
  section. A section whose value is a name in single quotes, such as
  `A: 'I'`, plays the same notes as that section. A missing section is silent.
- Inside a section, `<[bar 1] [bar 2] ...>` is one bar per cycle. `@2`
  holds a note or rest for two steps.
- `level(gain, {sections})` sets the lane's volume, with the extra factor for
  some sections. `.orbit(BUS.guitar)` sends the lane to the composer's bus.
  Some lanes also feed another bus, through `.layer(...)`.
- The `scene` lane switches the game's three match layers (menu, drive,
  final) at each section. `LAYER_OF` says which layer each section plays in,
  like the game's song mode. Set `PLAY_LAYER` to `'menu'`, `'drive'` or
  `'final'` to hear one layer throughout.
- `.postgain(1)` is the volume the timeline's lane slider edits.

## Guitar lanes

- In `riff` and `ring`, each note lasts until the next one, like a tab, so
  `d1@3 d1 d1@2` is the rhythm `x..xx.`. `.withHap(mute(1.67))` gates each hit
  the way the composer did. A hit stops a moment before the next pick and
  never rings longer than 1.67 sixteenths. Raise the number to let palm mutes
  ring longer. The ring lane uses 7.
- `edge`, `chug` and `chugHold` write each hit at its played length.
- `.layer(...)` doubles the part as two guitars panned left and right. Each
  hit picks a recorded take for each side, so repeated notes don't sound like
  the same sample.

## Sounds

The four Overtime songs play the Overtime instrument pack from Strudel Desk's
`t3/overtime-pack` branch. Its `ot_` sounds are the composer's own
instruments: the chip and lead synths, the guitar takes, the soloists, the
FluidR3 instruments and kit. Each renders the same samples the composer did.
A note's length and the lead's `glide` and `accent` shape the sound as they
did in Python.

Until Desk ships the pack, build it in the Desk repository with
`node scripts/overtime/bundle.mjs` and copy `dist/packs/overtime` into this
folder as `overtime/`. The first lines of each song load it.

`audio/` holds the composer's swell, drop and chirp effects, and the stand-in
sounds Iron Drive still uses. Iron Drive's own synthesized guitar is not in
the pack yet.

`overtime.mix({...})` in each song's header runs the composer's mix stage
live: saturation, EQ and echoes for each bus, the layers' reverb and glue, the
EQ curve, levels and limiters. Its numbers come from
`scripts/music-strudel/mixes.json`.

`scripts/music-strudel/README.md` explains how these files were generated.
