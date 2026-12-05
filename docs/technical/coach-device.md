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

Hard plays Standard, and swaps sides each game, so both rosters get Hard turns
and only one worker pool runs, as in a real match. A cell plays games until it
has 400 declarations, which puts the cut share within about 5 points.
The 4-sample cells set `BUDGETS.hard.samples` on the timing page only. The
game keeps 8.

## Run it

You need `adb`, a phone with USB debugging allowed for this computer, and
Chrome on the phone past its first-run screens. Unlock the phone and keep its
screen awake: Chrome throttles a hidden tab.

```sh
pnpm perf:coach-device --serial <adb serial> --cool-to 33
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
| `--cool-to` | no wait | Before each cell, wait up to 20 minutes for the battery to reach this temperature in °C |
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
