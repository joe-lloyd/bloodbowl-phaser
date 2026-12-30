# Hard on a real phone

`pnpm perf:coach-device` measures how the Hard computer coach plays in Chrome on
an Android phone, through the same search-worker pool the game uses. Run it
after any change that could make Hard slower or faster.

## What it measures

Hard stops each search at 1.5 s. Each decision it reports:

- whether the deadline cut the search: a playout skipped, a worker reply late,
  or the decision ending past the deadline;
- how many first-round samples each option got, out of 4 or 8;
- the decision time.

It reports declarations, the searches before each player action, as the main
result. Dice, push and follow-up answers are in the raw rows too.

## Cells

| Cell | Games | Samples |
| --- | --- | --- |
| `normal-8` | Eight pairings, two each in Sevens, Street, Gutter and Beach | 8 |
| `vampire-8` | Black Orc against Vampire in Sevens | 8 |
| `normal-4` | As `normal-8` | 4 |
| `vampire-4` | As `vampire-8` | 4 |
| `normal-24` | As `normal-8` | 24 |
| `vampire-24` | As `vampire-8` | 24 |

Hard plays Standard, and swaps sides each game, so both rosters get Hard turns
and only one worker pool runs, as in a real match. A cell plays games until it
has 400 declarations, which puts the cut share within about 5 points.
The 4-sample cells set `BUDGETS.hard.samples` on the timing page only. The
game keeps 8.

## Run it

Use `--compare-rust --cells normal-8,vampire-8` to time the two Rust coaches
on the same boards as Hard. The timing page passes each declaration's save to
a separate worker after the TypeScript search finishes. Each Rust coach starts
from that save with a fresh time bank.
The timer covers `Rival.choose()`, including candidate enumeration. It excludes
worker startup, loading WebAssembly and restoring the save. Only TypeScript
plays the selected move. Different choices are possible because each search
has its own random stream and time budget.

The paired table reports the median and 90th percentile for each coach. The
deadline and sample counts in the first table describe the TypeScript search.
The 4 and 24 sample experiments stay TypeScript only.

You need `adb`, a phone with USB debugging allowed for this computer, and
Chrome on the phone past its first-run screens. The phone must stay unlocked
and awake: Chrome freezes a hidden tab's workers. The script stops if the
phone locks, the tab hides, or no worker answers.

A phone whose panel must stay dark, kept awake by a mirror such as scrcpy
with `--turn-screen-off`, needs `--panel-off`. Opening Chrome can light the
panel, so the command restarts the mirror and checks it turned the display
off.

```sh
pnpm perf:coach-device --serial <adb serial> --first-cool-to 35 --max-start 38 \
  --cool-to 33 --panel-off ./panel-off.sh
```

The script:

1. Builds `scripts/perf/coach-device/` in production mode into
   `dist-coach-device/` and serves it on `127.0.0.1:4317`.
2. Maps the phone's `localhost:4317` to it with `adb reverse`, so the page has
   a secure context and its workers behave as on the live site.
3. Forwards `tcp:9231` to Chrome's DevTools socket, opens the page in Chrome
   and drives it with Playwright's `connectOverCDP`.
4. Plays each cell and appends one JSON row per decision to
   `sim-results/coach-device/<time>/rows-<cell>.jsonl`.
5. Writes `summary.md` and `cells.json` after each cell, then closes the tab
   and removes both port mappings. Ctrl-C does the same.

Options:

| Option | Default | Meaning |
| --- | --- | --- |
| `--serial` | none | The phone's adb serial |
| `--cells` | all four | A comma-separated list of cells |
| `--declarations` | 400 | Declarations per cell |
| `--cool-to` | no wait | Before each later cell, wait up to 20 minutes for the battery to reach this temperature in °C |
| `--first-cool-to` | `--cool-to` | Before the first cell, wait up to 30 minutes for this temperature |
| `--max-start` | none | Stop if the battery is still at or above this temperature after the first wait |
| `--panel-off` | none | A shell command run after Chrome opens and before each cell. It must turn the phone's panel off and exit non-zero if it cannot confirm that |
| `--port`, `--devtools-port` | 4317, 9231 | Local ports for the page and DevTools |
| `--out` | `sim-results/coach-device/<time>` | Output folder |
| `--no-build` | off | Serve the last build |

The summary also records the battery temperature and Android's thermal status
before and after each cell, and the median decision time of the first and last
quarter of each cell. A rise from first to last quarter means the phone
throttled.

## Limits

- The timing page plays the match on the main thread without drawing the
  board. The game also renders with Phaser while Hard thinks, which this does
  not count.
- Searched answers take time between declarations, as in a game, so they heat
  the phone too.

## Baseline: Galaxy S20, 5 Dec 2026

Exynos 990, Android 13, Chrome 158, panel off, 400 declarations per cell.
`navigator.hardwareConcurrency` reads 8, so the game starts 7 workers.

| Cell | Cut % | First-round samples per option | p50 s | p90 s | max s | Battery, start to end |
| --- | --- | --- | --- | --- | --- | --- |
| `normal-8` | 59.8 ± 4.8 | 7.54 of 8 | 1.52 | 1.55 | 1.82 | 34.8 to 43.6 °C |
| `vampire-8` | 86.3 ± 3.4 | 4.52 of 8 | 1.73 | 2.35 | 3.76 | 33.0 to 43.1 °C |
| `normal-4` | 32.3 ± 4.6 | 3.94 of 4 | 1.00 | 1.54 | 1.92 | 33.0 to 41.9 °C |
| `vampire-4` | 79.5 ± 4.0 | 3.26 of 4 | 1.69 | 2.34 | 3.35 | 33.0 to 43.7 °C |

Android's thermal status climbed from 0 to 3 or 4 within each 11 to 22 minute
cell. In normal cells the cut share rose about 10 to 20 points from the first
quarter to the last. Part of that may be the order of game types.

## Hard with the hand-over cut: Galaxy S20, 6 Dec 2026

Since 6 December Hard cuts each playout at the hand-over and plays 24 samples
within the same 1.5 s deadline. The same phone, panel off, 400 declarations
per cell, beside the full-reply baseline above:

| Cell | Cut % | Samples each search completes | p50 s | p90 s | max s | Battery, start to end |
| --- | --- | --- | --- | --- | --- | --- |
| `normal-8`, full reply | 59.8 ± 4.8 | 7.54 of 8, 94% | 1.52 | 1.55 | 1.82 | 34.8 to 43.6 °C |
| `normal-24`, cut | 54.5 ± 4.9 | 21.67 of 24, 90% | 1.51 | 1.54 | 1.64 | 29.6 to 43.5 °C |
| `vampire-8`, full reply | 86.3 ± 3.4 | 4.52 of 8, 57% | 1.73 | 2.35 | 3.76 | 33.0 to 43.1 °C |
| `vampire-24`, cut | 61.0 ± 4.8 | 18.64 of 24, 78% | 1.52 | 1.86 | 4.95 | 32.9 to 44.0 °C |

A cut sample costs about a third of a full one, so in normal games the phone
completes about as much search as before, and in the Vampire game, which
overran most, it completes about 40% more. Fewer searches overran the
deadline in both cells, and the Vampire p90 fell from 2.35 to 1.86 s. One
Vampire decision took 4.95 s, longer than any in the baseline.
