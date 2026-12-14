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
- `level({menu, drive, final}, {sections})` sets the lane's volume in each of
  the game's three match layers, and the extra factor for some sections.
  `LAYER_OF` says which layer each section plays in, like the game's song
  mode. Set `PLAY_LAYER` to `'menu'`, `'drive'` or `'final'` to hear one
  layer throughout.
- `.postgain(1)` is the volume the timeline's lane slider edits.

## Guitar lanes

- In `riff` and `ring`, each note lasts until the next one, like a tab, so
  `d1@3 d1 d1@2` is the rhythm `x..xx.`. `.withHap(mute(1.67))` gates each hit
  the way the composer did. A hit stops a moment before the next pick and
  never rings longer than 1.67 sixteenths. Raise the number to let palm mutes
  ring longer. The ring lane uses 7.
- `edge`, `chug` and `chugHold` write each hit at its played length and stop it
  with `.clip(1)`.
- `.layer(...)` doubles the part as two guitars panned left and right. Each
  hit picks one of three recorded takes for each side, so repeated notes
  don't sound like the same sample.

## Sounds

`audio/` holds the composer's own recordings: the Bass VI guitar takes
(`bassvi_palm`, `bassvi_ring`), the breakdown chugs, the lead guitar, the
clean guitar, the synth bass, the FluidR3 drum kit and the swell and drop
effects. Featured instruments such as `gm_violin:3` and `gm_sitar:1` load
the same FluidR3 soundfont from Strudel's soundfont library, which needs a
network connection. The chip, lead synth and pad sounds are Strudel synths
that approximate the composer's synthesized voices.

`scripts/music-strudel/README.md` explains how these files were generated.
