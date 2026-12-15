# Sound credits

Iron Drive is the default song. Choose a song in Sound settings or Match
Options. It loops until you choose another, with three synchronized layers
for menus, drives and final turns.

| Song | BPM | Featured instrument |
| --- | --- | --- |
| Iron Drive | 150 | Chip melody and lead guitar |
| Red Card Requiem | 168 | Carnyx |
| Mirage Engine | 156 | Hurdy-gurdy |
| Pinball Wizardry | 168 | Steel pan and ocean drum |
| Cathedral End | 132 | Theremin |
| Petal Slipstream | 144 | Harp and bowed strings |
| Slag and Thunder | 132 | Hammered dulcimer and anvil |
| Hollow Moon | 150 | Glass bell, organ and violin |
| Tuskhold March | 150 | Horns and war drums |
| Last Orders | 132 | Saxophone and electric piano |
| Low Tide Larceny | 120 | Trombone and fretless bass |
| Copper Serpent | 150 | Sitar |
| Negative Voltage · Metal mix | 128 | Eight-string guitar, picked bass, double kick and bells |
| Negative Voltage · Drone mix | 128 | Turbine and vowel drones, stereo stutters |
| Negative Voltage · Electronic original | 128 | Synthesized bass, lead and percussion |

The three recordings of Negative Voltage share synthesized match cues.
The electronic original and drone mix use oscillators and noise throughout.
The metal mix adds the Overtime guitar sounds, including the sampled
guitars credited below.

The other songs use the guitar sources below and instruments and drums from
[FluidR3 GM](fluid-r3.txt) by Frank Wen, including the source samples
for Petal Slipstream’s harp and Low Tide Larceny’s trombone.

Iron Drive runs at 150 BPM. Each stereo part lasts 48 bars.
`lanterns-layered.mp3` opens with the low riff, kick and synth bass.
`rush-layered.mp3` adds the full kit. `overtime-layered.mp3` brings in double
kicks and tremolo picking.

The 8-bit melody runs throughout the score. An industrial synth doubles
selected phrases. The sampled Fender lead guitar comes in at 38.4 seconds
for four bars and returns for one bar in the finale. All three tracks use
the same arrangement so the parts stay in sync as the match builds.

The low riff layers two guitar parts. The first pairs
muted Squier Bass VI notes with ringing Fender chords. A second Bass VI part
doubles the accents and adds short palm-muted hits between them. Both use
different takes on each side through Matt Hartman’s [RiffSmith Distorted
amp and cabinet model](https://github.com/hartmamt/riffsmith).

The high tremolo part uses synthesized guitar strings. The casualty cue follows
two muted hits with a sustained low chord. The turnover guitar drops
through a minor third and bends down on the last chord. A Fender lead
answers the touchdown riff over two stadium recordings. The referee
whistles use lower pitches and softer attacks.

The button, coin and player controls use synthesized chimes.
Footsteps use a pitched cut of the first knockdown. Dice use the original
Kenney recordings for rolls and individual tray impacts.

`scripts/build-sounds.sh` prepares the source cuts only. Use a scratch output
directory to keep the finished mixes intact.

Freesound files come from the public MP3 previews of each sound, which need no
login. Kenney files come from the free asset packs.

## Sources

| Source | Author | License |
| --- | --- | --- |
| [FSBS Electric Guitar Direct](https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html#FSBS_Direct) | FreePats | CC0 1.0 |
| [Pastabass, Tagliatelle](https://github.com/sfzinstruments/karoryfer.pastabass) | Space Coyote and Karoryfer Samples | CC0 1.0 |
| [Soccer Kick.wav](https://freesound.org/people/musita182/sounds/261267/) | musita182 | CC0 1.0 |
| [Hard Swing 1](https://freesound.org/people/magnuswaker/sounds/523230/) | magnuswaker | CC0 1.0 |
| [Throwing / Whip Effect](https://freesound.org/people/denao270/sounds/346373/) | denao270 | CC0 1.0 |
| [bouncing football ball off the ground](https://freesound.org/people/13GPanska_Lakota_Jan/sounds/378355/) | 13GPanska_Lakota_Jan | CC0 1.0 |
| [BallCatch.wav](https://freesound.org/people/ToastHatter/sounds/514989/) | ToastHatter | CC0 1.0 |
| [Glove Catch 12 FF003.aif](https://freesound.org/people/martinimeniscus/sounds/164536/) | martinimeniscus | CC0 1.0 |
| [body_hit.wav](https://freesound.org/people/insanity54/sounds/276600/) | insanity54 | CC0 1.0 |
| [BODY FALL - V HVY - DIRT](https://freesound.org/people/leonelmail/sounds/504626/) | leonelmail | CC0 1.0 |
| [Body fall.wav](https://freesound.org/people/DylanTheFish/sounds/417994/) | DylanTheFish | CC0 1.0 |
| [Thud / Falling on wooden floor / Snapping, breaking neck](https://freesound.org/people/Breviceps/sounds/447922/) | Breviceps | CC0 1.0 |
| [Referee whistle sound.wav](https://freesound.org/people/Rosa-Orenes256/sounds/538422/) | Rosa-Orenes256 | CC0 1.0 |
| [Trillerpfeife/ Whistle](https://freesound.org/people/Musik-Fan/sounds/631849/) | Musik-Fan | CC0 1.0 |
| [19 Football Crowd - Reaction To Goal](https://freesound.org/people/D.jones/sounds/528799/) | D.jones | CC0 1.0 |
| [goalloop](https://freesound.org/people/huubjeroen/sounds/113698/) | huubjeroen | CC0 1.0 |
| [Casino Audio](https://kenney.nl/assets/casino-audio) | Kenney | CC0 1.0 |
| [Impact Sounds](https://kenney.nl/assets/impact-sounds) | Kenney | CC0 1.0 |

## Source cuts

| File | Game sound | Made from |
| --- | --- | --- |
| `ball-bounce-1.mp3` to `ball-bounce-4.mp3` | Ball bounce | Four single bounces from "bouncing football ball off the ground", low-passed |
| `fumble.mp3` | Fumble | "BallCatch.wav", then four fading bounces from "bouncing football ball off the ground" |
| `kickoff.mp3` | Kick-off | "Soccer Kick.wav" with "Hard Swing 1" under it |
| `pass-1.mp3` | Pass | "Throwing / Whip Effect" |
| `pass-2.mp3` | Pass | "Hard Swing 1" |
| `catch-1.mp3` | Catch | "BallCatch.wav" |
| `catch-2.mp3` | Catch | "Glove Catch 12 FF003.aif" |
| `block-impact-1.mp3` to `block-impact-3.mp3` | Block impact | Kenney Impact Sounds `impactPunch_heavy_000`, `_002`, `_004` |
| `block-impact-4.mp3` | Block impact | "body_hit.wav" |
| `pushback-1.mp3`, `pushback-2.mp3` | Pushback | Kenney Impact Sounds `impactPunch_medium_000`, `_003` |
| `knockdown-1.mp3` | Knockdown | "BODY FALL - V HVY - DIRT" |
| `knockdown-2.mp3` | Knockdown | "Body fall.wav" |
| `injury-hit.mp3` | KO or injury | "Thud / Falling on wooden floor / Snapping, breaking neck" over Kenney `impactSoft_heavy_002` |
| `dice-roll-1.mp3` to `dice-roll-3.mp3` | Dice roll | Kenney Casino Audio `dice-throw-1` to `dice-throw-3` |
| `dice-clack-1.mp3` to `dice-clack-3.mp3` | 3D dice tray collisions | Single knocks cut from Kenney Casino Audio `die-throw-3` and `die-throw-1` |
| `turnover-fall.mp3` | Turnover | "Referee whistle sound.wav" |
| `foul-whistle.mp3` | Foul | "Referee whistle sound.wav", twice |
| `send-off-whistle.mp3` | Send-off | "Trillerpfeife/ Whistle" |
| `final-whistle.mp3` | End of half or game | Two short blasts of "Referee whistle sound.wav", then "Trillerpfeife/ Whistle" |
| `stadium-lead.mp3` | Touchdown | The goal reaction starting at 3.88 seconds, layered with "goalloop" and the low guitar riff |

## Musical plays

Each song has its own `plays.mp3` sample bank and `plays.json` arrangement.
The banks contain synthesized contact, whistles, throws and crowd sounds
alongside the song's instruments. Dice rolls keep their original sounds.

Each play specifies its length in quarter notes, the offset and duration
of the immediate effect and one note sequence per possible starting beat.
A sequence indexes the song's note table. Each note stores a sample offset,
delay within the phrase, duration and left and right gains. Offsets and
durations use frames at 44,100 Hz. Playback converts them to the device rate.
The music stays on its original clock underneath the replacement phrase.
