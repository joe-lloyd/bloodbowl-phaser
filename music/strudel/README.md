# Blood Bowl Sevens soundtrack in Strudel

The thirteen game songs as Strudel code. Open this folder in Strudel Desk, or run
`strudel folder <path to this folder>`.

| Song | BPM | Bars | Source |
| --- | --- | --- | --- |
| `red-card-requiem.js` | 168 | 64 | Take 4 of the Overtime composer |
| `mirage-engine.js` | 156 | 64 | Take 8 |
| `pinball-wizardry.js` | 168 | 64 | Take 6 |
| `cathedral-end.js` | 132 | 64 | Take 6 |
| `iron-drive.js` | 150 | 48 | Iron Drive's scripts, captured note by note |

## Pitches

Each of the eleven pitches plays its own theme during a match.

| Song | Pitch | Instrument | Lanes |
| --- | --- | --- | --- |
| `cathedral-end.js` | Graves, the stadium's crypt ground | Theremin | `theremin` |
| `pinball-wizardry.js` | Beach | Steel pan, plus ocean-drum waves | `steelpan`, `waves` |
| `mirage-engine.js` | Crown Market | Hurdy-gurdy | `gurdy`, `drone`, `chien` |
| `iron-drive.js` | Sewer, Gutter Bowl's sewer | Chip melody and lead guitar | `chip`, `leadGuitar` |
| `red-card-requiem.js` | Deathbowl | Carnyx, an Iron Age war horn | `carnyx`, `call` |

- The theremin, steel pan, hurdy-gurdy and carnyx are synthesizers in the
  Overtime pack: `ot_theremin`, `ot_steelpan`, `ot_gurdy` and `ot_carnyx`.
- `legato(...)` in `cathedral-end.js` slides each theremin note in from the
  note before it, when the two touch.
- `ot_gurdy` plays the melody strings with `n(0)`, the drone strings with
  `n(1)` and the buzzing trompette with `n(2)`.
- `ot_carnyx` with `n(1)` plays an octave down. With `accent`, held notes
  howl downward at the end.
- `ot_steelpan` rolls any note longer than 0.45 s, the way pan players hold a
  note.
- The ocean drum is a recording from the Versilian
  Community Sample Library, which is CC0. `scripts/music-strudel/vcsl.py`
  fetches and trims it into `audio/`.

## Six original scores

Each entry in `FORM` lasts four bars. The `dynamics` array selects a match
mix for each entry when playing in Desk.

| Song | Ground | BPM | Bars | Featured instruments |
| --- | --- | --- | --- | --- |
| `petal-slipstream.js` | Petal Court | 144 | 64 | Harp and bowed strings |
| `slag-and-thunder.js` | The Crucible | 132 | 48 | Hammered dulcimer and anvil |
| `hollow-moon.js` | Black Crescent | 150 | 48 | Glass bell, organ and violin |
| `tuskhold-march.js` | Tuskhold | 150 | 48 | Horns and war drums |
| `last-orders.js` | Lantern Row | 132 | 48 | Saxophone and electric piano |
| `low-tide-larceny.js` | Low Water Market | 120 | 56 | Trombone and fretless bass |

The anvil and glass bell are original synthesized samples in `audio/`.
The harp (`petalharp`) adds synthesized strings to a sampled pluck. The
trombone has separate straight attacks (`wharfbrass`) and slides into
the note (`wharfscoop`). Both instruments use samples from Frank Wen's
[FluidR3 GM](../../public/assets/sounds/fluid-r3.txt). The other instruments
use the Overtime pack. Each song's `plays.json` indexes its companion
`plays.mp3` by starting beat.

## Copper Serpent

`copper-serpent.js` is a 64-bar bonus track at 150 BPM. Pick it in Music
or the menu sound settings. Matches still use their pitch themes.

The `sitar` lane uses the bent notes of `ot_guest2` from the original
Mirage Engine. The higher `chikari` and lower `lowSitar` parts use
`ot_sitar`. The heavy guitars drop out for the solo at bar 33.

## Negative Voltage

`negative-voltage.js` is an 80-bar industrial metal bonus track at 128 BPM.
It combines synthesized electronics, drums, bass and bells with the
Overtime guitar banks. `overtime.stage` handles distortion, stereo delay and layer levels.
The `ot_scene` event switches mixes and schedules gain changes. It runs once
every four bars so the stutters and fades can span the whole section.

- Edit `hook`, `answer` and `teeth` to change the electronic riffs.
- `hits` locks the picked bass to the eight-string part. `eight` uses
  `iron_eight_mute`, `chug` doubles it with different `ot_clamp` takes
  on the left and right, and `openStrings` lets the accents ring.
- In `pedals`, `r` and `l` trigger separate right and left kick samples.
  `backing` pulls the electronic kick and synth parts down in heavy sections.
- `bells` answers the riff above the guitars. The `bronze` bus gives the
  strikes a room and stereo repeats that carry across the stops.
- `bars(...)` cycles through one, two or four bars in a section.
- `horizon` and `vertigo` sustain the turbine, vowel drone and rising
  octave layers for up to four bars. The `swell` points control their level
  in beats. Both drones come forward in the break at 1:00.
- `holes` lists the beats within each section where the original parts cut
  out. The new effects keep playing through these gaps. `stutters` sends
  short pieces of the riff and drums through twelve accelerating echoes.
- `steel`, `mutter`, `moths` and `bends` trigger the metallic impacts,
  growls, digital chirps, pitch sweeps and tape stops.
- The `splinters` lane chops and repitches percussion. The `rupture`
  lane plays fragments of the bass and lead in reverse and forward at
  changing speeds.
- `audio/voltage/strudel.json` maps the synthesized samples to FLAC files.
  The Python source for the sounds and cues lives in `scripts/music-strudel/`.

## Where the first five songs come from

The notes come from the Python composer that rendered the game's MP3s. Each
note in the four Overtime songs was checked against the stems that take
rendered. Iron Drive's notes were recorded from the scripts that made it, and
rebuild the game's three stems from them.

## Reading the first five scores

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

All thirteen songs load the Overtime pack from Strudel Desk's
`t3/overtime-pack` branch. Its `ot_` sounds are the composer's own
instruments: the chip and lead synths, the guitar takes, the soloists, the
FluidR3 instruments and kit. Each renders the same samples the composer did.
A note's length and the lead's `glide` and `accent` shape the sound as they
did in Python.

Until Desk ships the pack, build it in the Desk repository with
`node scripts/overtime/bundle.mjs` and copy `dist/packs/overtime` into this
folder as `overtime/`. The first lines of each song load it.

`audio/` holds the composer's swell, drop and chirp effects.

Most songs use `overtime.mix({...})` to run the composer's mix stage
live: saturation, EQ and echoes for each bus, the layers' reverb and glue, the
EQ curve, levels and limiters. The four converted Overtime scores take their
settings from `scripts/music-strudel/mixes.json`. The other scores set their own
mix levels directly in the song files.

## Iron Drive

Iron Drive plays the pack's `iron_` sounds: its keys and pad, the old drum,
bass and guitar bed, the sub, pulse and blast parts, the chip melody and the
industrial synth. The riff and the lead guitar play the composer's amp
recordings, one take per note. Those lanes use `.withHap(place)` so each note
picks the take recorded at its place in the song. A changed note picks the
nearest take with the same pitch and length.

- `hold(n)` holds each note for n sixteenths, whatever its written length.
- `.tune(.097)` detunes the second pad layer, as the composer did.
- `side` picks the left or right of a doubled guitar part, `duty` the chip's
  pulse width, and `sweep` the industrial synth's filter, which follows a
  4-bar cosine.

`overtime.stage({...})` in the header rebuilds Iron Drive's mix. The keys and
the old bed each have their own room and saturation. The chip, industrial and
lead guitar sum into the lead, whose `RIDES` follow the composer's level
automation. Three layers, one per game scene, each get a room and saturation.
`all((x) => overtime.warm(x, ...))` renders every synth note ahead of
playback, so the first pass through the song doesn't stutter.

`scripts/music-strudel/README.md` explains how these files were generated.

## Game stems

`scripts/music-strudel/bounce.mjs` renders a song offline with Strudel and the
Overtime pack, one game layer at a time, and `stems.py` turns those renders
into the game's MP3s. `scripts/music-strudel/README.md` has the commands.
