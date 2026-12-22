# Mass match simulation

`pnpm sim` plays whole Sevens matches with no browser, hundreds at a time,
and checks the rules after every command. Scenario cases prove that one rule
works in one set-up. Simulation finds what breaks when the rules meet each
other in real play.

Recordings can be replayed, inspected step by step, opened on the real board,
or committed as regression tests. Runtime depends on the coach and workload.

## Run a batch

```bash
pnpm sim --games 200                          # heuristic coaches, every roster
pnpm sim --games 500 --coach random           # the fuzzer
pnpm sim --home heuristic --away random       # mix coaches
pnpm sim --rosters Human,Orc --games 50       # one matchup
pnpm sim --games 40 --coach hard --concurrency 4
pnpm sim --games 4 --coach jev --concurrency 4  # Jev, see below
```

Match `i` uses seed `--seed + i`. The first seed also fixes the roster
pairings for the batch. Changing the worker count keeps those pairings.

For local coaches, set `--concurrency` to the number of CPU cores you want
to use. It defaults to one and stops at the available CPU count. Each worker
plays a whole match, writes any recording and takes the next seed. Hard
keeps its full search budget. More workers let you finish more matches
per hour and use more memory. They do not split a single match across cores.

The run writes `summary.json` and one recording per match that had a finding
to `sim-results/<timestamp>/` (`--record all` keeps every match). It prints
the findings grouped by kind, with a replay command for the first example:

```text
60/60 matches reached full time, 35 touchdowns, 566 commands and 391 ms per match on average.
Commands exercised: move 12131, declare-action 7662, block 1212, ...

Findings (blocking first):
  FAIL invariant:downed-player-holds-ball: 13x in 1 matches
       team2-player-3 (Bloodborn Marauder) at (9,7) is Prone with the ball
       pnpm sim:replay sim-results/.../1018-goblin-vs-khorne.json --step 516
```

The exit code is 1 when any blocking finding appears, so a batch can gate CI.

## Play whole careers

`pnpm sim:career` plays the Career from the first trial to open seasons with no
browser. It uses the game's own story, squad, match and save code. After every
step it saves the career and reads the save back.

```bash
pnpm sim:career                                   # four careers, one open season each
pnpm sim:career --careers 64 --seasons 3          # a full check
pnpm sim:career --seed 19 --careers 1             # play one career again
```

A career takes about two minutes. Each one plays a different hero and reserve
team. The batch prints how many reached the end, the crowns at the end of each
act, and where any career stopped and why. The exit code is 1 when a career
stops early. Each career's story is written to `sim-results/careers/`.

Use it after you change Career rules, money, squads or saves. It finds dead ends,
broken scenes, unreadable saves and money that piles up or runs out. It does not
check the screens. A computer coach plays both sides and picks the errands, so
read its results as a guide to balance, not as how a person plays.

## The coaches

A coach only ever picks from candidates that the engine's own legality
checks produced (`src/simulation/candidates.ts`). It never builds a command.

| Coach       | What it is for                                                                                                                                                                                                          |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `heuristic` | Plays recognisable Blood Bowl: carries the ball forward, blocks with the stronger player, chases the opposing carrier. Scores about one touchdown every two matches, so it reaches drive resets, scoring and kick-offs. |
| `planner`   | The computer coach. Plans each turn in risk order, safe actions first, with paths chosen by the chance of making every roll. See [the computer coach](technical/computer-coach.md).                                     |
| `hard`      | The planner with a sampled lookahead on each new activation. `legend` looks harder. Both take about a minute a game or more, so run them with few games and many workers.                                               |
| `random`    | The fuzzer. Picks a command type at random, then a target. Reaches passes, hand-offs, fouls, special actions and odd sequences no sensible coach would try.                                                             |
| `jev`       | Asks Jev, TypeSafe's System One model, which player should act next and how. Everything else falls back to the heuristic.                                                                                               |

### Jev

Jev answers a typed Choice question over the heuristic's eight best legal
options plus "end the turn", given the board as JSON. It needs an API key:

```bash
TYPESAFE_API_KEY=... pnpm sim --home jev --away heuristic --games 10 --concurrency 4
```

A match makes about 35 calls at around 190 ms each, roughly 60,000 input
tokens. Calls overlap across matches with `--concurrency`. A failed call
falls back to the heuristic and is counted in the summary. Recordings store
commands, not Jev's answers, so replaying a Jev match needs no key.
Jev's reasoning for each pick (probability and confidence) is kept in the
recording's `note` field.

Jev's confidence on these picks is modest, 0.3 to 0.5, and it ends turns
early more often than a good coach would. Treat it as a source of
human-like variety, not as a strong player. The heuristic and random coaches
find most bugs.

## Compare two coaches

`pnpm sim bench` measures one coach against another. Every seed is played
twice, with the same two rosters, and the coaches swap sides for the second
match. That cancels the roster match-up and most of the dice luck. A coach
playing itself comes out exactly even.

```bash
pnpm sim bench --coach heuristic --vs random --games 200
pnpm sim bench --coach heuristic --vs heuristic --games 200 --puzzles 0
```

Matches run in parallel child processes, one per CPU less one by default
(`--workers`). The report gives:

- wins, draws and losses for the coach under test, with a 95% Wilson
  interval on its win rate
- touchdowns per game for each side, and the touchdown difference
- turnovers per game and per turn played
- Dodge and Rush rolls per game, and how many failed, re-rolls included

It also plays the coaching puzzles in `src/simulation/puzzles.ts` for both
coaches, 50 seeds each by default (`--puzzles`). A puzzle is one turn from a
fixed position with a known right answer: score this turn, blitz the carrier,
cage up, break a cage, and stall. The match numbers say whether a coach wins;
the puzzles say why.

The full report, with every game, is written to `--out` as JSON. The exit
code is 1 if any game broke an invariant, crashed or stalled.

Baseline on 2026-11-04, from seed 1:

| Match-up               | Games | Result                     | TD per game | Turnovers per turn |
| ---------------------- | ----- | -------------------------- | ----------- | ------------------ |
| heuristic vs heuristic | 200   | 34 won, 132 drawn, 34 lost | 0.20 each   | 18.0% each         |
| planner vs heuristic   | 400   | 334 won, 60 drawn, 6 lost  | 1.52        | 25.1%              |
| hard vs heuristic      | 200   | 173 won, 27 drawn, 0 lost  | 1.56        | 24.3%              |

With no team re-rolls (`--rerolls 0`), the planner wins 145, draws 53 and
loses 2 of 200, with 1.11 touchdowns a game.

On 2026-11-05, after the standards work, the planner won 1029, drew 157 and
lost 14 of 1200 against the heuristic with `--standards`, with 1.60
touchdowns a game and turnovers on 24.6% of turns.

The heuristic solves score-this-turn 50 times in 50 and blitz-the-carrier 20
times, and never cages up, breaks a cage or stalls.

The planner solves score-this-turn and cage-up 50 times in 50, stall 45 times
and blitz-the-carrier 32 times. Neither coach breaks a four-corner cage yet.

To compare two versions of a coach, freeze a copy of the source tree and play
against its planner with `--vs-module`. `--vs-weights` does the same for a
weight file, and `--rerolls` sets the team re-rolls. The heuristic is too weak
to separate two good planners: both win about 85% of the time against it.

### Judge each roster against its standard

`--standards` gives every roster the same share of games and prints how each
one did against its standard (`src/simulation/standards.ts`):

```bash
pnpm sim bench --coach planner --vs heuristic --games 1200 --standards --puzzles 0
```

The brief asks the coach for about two touchdowns a game against the
heuristic. Races do not score alike, so the two touchdowns are an average over
the rosters, shared out by each race's touchdowns a game in real Blood Bowl.
Skaven aim for 2.79 a game, Dwarfs for 1.89 and Ogres for 1.42.

The bar is the SPP those touchdowns are worth at the usual 3 each. Each team
earns towards it at its own rules' values. A Brawlin' Brutes team earns 2 SPP
for a Touchdown and 3 for a Casualty, so its casualties stand in for the
touchdowns it does not score. Other teams count touchdowns only.

The real rates are from the eleven-player game. A Sevens pitch is 20 squares
long against 26, and the two Lines of Scrimmage are 7 squares apart, so
nobody starts in contact. Blocks in Sevens are chosen, not forced, which is
why casualties count only for the Brutes and no casualty rate is carried over
from the full game. No per-race Sevens figures are published yet; the
touchdown shares assume the races rank in Sevens as they do in the full game.

For each roster the table gives games, wins, touchdowns against the aim,
casualties, SPP a game against the aim, and the blocks, blitzes, passes,
hand-offs and fouls it declared a game. The last lines count the rosters that
met their standard and give the share of the standards: each roster's SPP over
its aim, at most 1, averaged over the rosters. Over 1200 games that share
moves by about 0.015 from one set of seeds to the next.

The real rates come from the public
[FUMBBL match dataset](https://github.com/gsverhoeven/fumbbl_datasets) (CC0):
452,418 team-games under the BB2020 rules, 2020 to 2024, without concessions,
mirror matches or teams above 1300k. `scripts/coach/race-rates.ts` rebuilds
`src/simulation/raceRates.ts` from its CSV files.

### Tuning the weights

`pnpm sim tune` hill-climbs the planner's weights by self-play. Each
generation mutates a few weights, plays every mutant against the current best
on the same mirrored seeds, and plays the best mutant again on fresh seeds. It
is promoted only if it clears 50% of the points by one and a half standard
errors.

```bash
pnpm sim tune --generations 8 --mutants 8 --games 300 --confirm 1000 --workers 15 --out weights.json
```

`--objective standards` climbs the share of the standards instead. Each mutant
plays the heuristic, every roster getting its share of games. The best one
replaces the current weights only if it beats them on the same fresh seeds by
0.015.

A game that breaks an invariant, crashes or stalls is left out of its weights'
score, and the tuner prints its seed and finding. A worker process that dies
still stops the run.

```bash
pnpm sim tune --objective standards --generations 6 --mutants 6 --games 600 --confirm 1200 --workers 13 --out weights.json
```

## What is checked

After every accepted command (`src/simulation/invariants.ts`):

- one player per square, players and ball on the pitch;
- on-pitch players are Standing, Prone or Stunned; no Prone or Stunned player
  off the pitch during play;
- at most seven players per side on the pitch;
- re-rolls never negative;
- scores never fall and never rise by more than one in a single command;
- no Prone or Stunned player holds the ball once the command has settled;
- the active player belongs to the team whose turn it is;
- turn and half counters stay in range.

Also recorded as findings:

- `engine-error`: the engine threw an exception;
- `rejected-candidate`: the engine refused a command its own legality checks
  offered (a warning; `--strict` makes it blocking);
- `no-candidates`: the game waits but offers nothing legal;
- `budget-exhausted`: the match did not finish within the command budget;
- at full time, every touchdown on the scoreboard is credited to a scorer in
  the match statistics, so progression awards the SPP.

## Watch a match

`--html` writes a playback page next to every recording, plus an
`index.html` that links them all. It keeps every match unless `--record`
says otherwise.

```bash
pnpm sim --games 20 --html --out sim-results/watch
pnpm sim:replay <recording.json> --html match.html   # one match
```

Each page is a single file that opens from disk. It draws the pitch and
plays the match back step by step, with play, pause, speed, a scrubber, and
jumps to the next turn or the next touchdown or turnover. Beside the pitch it
shows each step's dice and notices, the full step list, and any rule the
step broke. Hover a player for their stats and skills. The address keeps the
step (`#step=120`), so a link points at a moment. Jev's probability and
confidence for each pick appear under the step.

To browse pages in htmlify on old-mac, copy a run's folder into
`~/htmlify/bloodbowl/` and rebuild the indexes, as described in the HomeLab
repository's `old-mac/htmlify/README.md`.

## Investigate a finding

```bash
pnpm sim:replay <recording.json>                   # replay, verify the final state
pnpm sim:replay <recording.json> --step 516        # the six steps up to 516, and the state
pnpm sim:replay <recording.json> --step 516 --save-out save.json
```

A replay re-runs the recorded commands against a fresh engine with the same
seed, and checks the invariants again. It reports the first step that behaves
differently from the recording.

`--save-out` writes a match save at that step. To look at it on the real
board, run `pnpm dev`, open the browser console on the app, paste the
contents of `save.json` after `const save =`, and run:

```js
const save = /* paste save.json here */;
localStorage.setItem("bloodbowl_local_match_save", JSON.stringify(save));
```

Then open `/play`. The game resumes at that exact step.

## Turn a finding into a regression test

1. Replay the recording to the step that exposed the bug:

   ```bash
   pnpm sim:replay <recording.json> --step 516
   ```

2. Build that board in a test under `__tests__/headless/` that drives the
   headless game and asserts what the step must now produce.
3. Fix the engine.

Recordings made before 20 November 2026 hash their final state in key
insertion order, so replay them with the source that made them.

## Prove an engine change keeps every result

A refactor that should not change play must leave every two-team match
ending in the same state. `pnpm parity` checks that. It plays 210 Sevens
matches and 40 each of Street Bowl, Beach Bowl and Gutter Bowl, planner
against planner from seed 7000, and keeps each match's final-state hash.

Record the hashes on the pull request's base and on its head, then compare:

```bash
heavy sim pnpm parity record sim-results/parity-base.json   # from a frozen copy of the base
heavy sim pnpm parity record sim-results/parity-head.json   # from the branch
pnpm parity compare sim-results/parity-base.json sim-results/parity-head.json
```

The compare exits 1 and lists every changed match when any differ. Replay one
of them on both trees:

```bash
pnpm parity replay sevens/7003 sim-results/replay-head.json
```

The replay plays the same rosters, game type and seed as the batch and writes
the whole command recording. The first entry where the two recordings' `steps`
differ is the first command the change affected. A plain `pnpm sim --seed 7003`
draws a different roster pair, so it cannot stand in for the replay.

## Where things live

| Path                                      | Contents                                            |
| ----------------------------------------- | --------------------------------------------------- |
| `src/simulation/candidates.ts`            | Legal candidates at any decision point              |
| `src/simulation/coaches/`                 | The heuristic, random and Jev coaches               |
| `src/simulation/ai/`                      | The planner, the computer coach                     |
| `src/simulation/runMatch.ts`              | One match, its findings and its recording           |
| `src/simulation/bench.ts`                 | Mirrored coach benchmark and its report             |
| `src/simulation/standards.ts`             | Each roster's standard                              |
| `src/simulation/raceRates.ts`             | Real per-race rates, generated                      |
| `src/simulation/ai/evaluationWeights.ts`  | The position score's weights, generated             |
| `src/simulation/puzzles.ts`               | One-turn coaching puzzles                           |
| `src/simulation/invariants.ts`            | Rules checked after every command                   |
| `src/simulation/replay.ts`                | Replay, trim, and match-save export                 |
| `src/simulation/viewer.ts`, `viewer.html` | Playback pages and the batch index                  |
| `src/simulation/cli.ts`                   | `pnpm sim` options and subcommands                  |
| `src/simulation/commands/`                | One module per subcommand: run, replay, bench, tune |
| `__tests__/simulation/`                   | Harness test and committed recordings               |

## Evaluate the public computer-team templates

The catalogue study uses the same Bonehead recipes as competition entrants,
including their players, bench, veteran and native reroll banks. It runs a
complete home-and-away template league, calibrates against the old heuristic,
and compares the planner with deterministic Hard and Legend coaches. It also
records skill effects and tactical contexts, verifies the named rule outcomes,
and audits actions missing from the simulator candidate seam.

```bash
pnpm exec tsx scripts/coach/catalogue-study.ts --workers 10 --out sim-results/catalogue-study
```

The [study guide](../scripts/coach/catalogue-study/README.md) describes cohort
selection, exact replay, resuming a batch, rare-rule probes and generating the
standalone HTML workbook with CSV exports. This evaluates frozen scripted
policies; it does not automatically train or promote new AI weights.

## Advanced skill follow-up

The [advanced skill study](../scripts/coach/advanced-study/README.md) adds six legal advancements to each public recipe, with focused and cost-matched randomized allocations. It runs 1,944 mirrored planner matches and 32-seed skill-present/removed probes across 160 rule configurations on Daily Driver. Actual initial-state traces are replay-verified before results are saved.

The offline dashboard combines the original 7,776 games with the advanced round and supplies a roadmap for all 108 skill/trait names. All 72 learnable skills are assigned to advanced players. Controlled script effects, natural match events, native trait exposure and AI choice diagnostics remain distinct. A zero trigger count cannot establish that a passive mechanic was unused.

Focused coverage builds took 49.5% of points against randomized allocations (mirrored-pair 95% bootstrap interval 46.2–53.1%). These coverage packages do not establish an optimized skill-development strategy. The planner still needs action and tactical modules before it can exploit several specialized abilities. The production AI is unchanged.
