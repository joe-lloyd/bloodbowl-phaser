# How fast the Rust coach is

All times come from Joe's M2 Max, one thread, Node 22 for TypeScript and WebAssembly. Every run asks the coach for each choice of a recorded match, from the same board and with the same dice. Both sides must choose the same thing, or the run fails. Hard runs without its 1.5 second limit, so TypeScript and Rust do the same work.

## TypeScript against Rust, 30 December 2026

Milliseconds for one choice.

| Coach and choice | Choices | | TypeScript | WebAssembly | Native | WebAssembly is faster by |
| --- | --- | --- | --- | --- | --- | --- |
| Hard, declare an activation, Sevens | 216 | median | 89.2 | 7.8 | 4.2 | 11 times |
| | | 90th percentile | 1008 | 77.8 | 46.3 | 13 times |
| | | mean | 370 | 29.9 | 18.2 | 12 times |
| Hard, declare an activation, Gutter Bowl | 123 | median | 74.7 | 4.8 | 2.7 | 16 times |
| | | 90th percentile | 1218 | 104 | 64.3 | 12 times |
| | | mean | 356 | 28.6 | 17.7 | 12 times |
| Hard, answer a question, Sevens | 203 | median | 30.9 | 1.9 | 1.1 | 16 times |
| | | 90th percentile | 294 | 25.8 | 17.3 | 11 times |
| | | mean | 103 | 8.5 | 5.1 | 12 times |
| Hard, answer a question, Gutter Bowl | 124 | median | 23.3 | 1.6 | 1.0 | 15 times |
| | | 90th percentile | 155 | 12.2 | 7.4 | 13 times |
| | | mean | 55.8 | 4.3 | 2.6 | 13 times |
| Planner, declare an activation, Sevens | 248 | median | 3.37 | 0.24 | 0.14 | 14 times |
| | | 90th percentile | 19.0 | 1.15 | 0.60 | 16 times |
| | | mean | 6.59 | 0.49 | 0.25 | 14 times |
| Planner, declare an activation, Street Bowl | 121 | median | 1.66 | 0.17 | 0.09 | 10 times |
| | | 90th percentile | 5.22 | 0.53 | 0.25 | 10 times |
| | | mean | 2.51 | 0.34 | 0.11 | 7 times |
| Planner, declare an activation, Beach Bowl | 113 | median | 2.02 | 0.16 | 0.07 | 13 times |
| | | 90th percentile | 10.9 | 0.74 | 0.29 | 15 times |
| | | mean | 4.24 | 0.42 | 0.15 | 10 times |
| Planner, declare an activation, Gutter Bowl | 111 | median | 2.38 | 0.26 | 0.14 | 9 times |
| | | 90th percentile | 11.8 | 1.20 | 0.53 | 10 times |
| | | mean | 4.98 | 0.53 | 0.23 | 9 times |

These are first passes, so WebAssembly pays for its own warm-up as TypeScript does. On a later pass the planner needs 20 to 50 percent less, for example 0.17 instead of 0.34 ms for the Street Bowl mean.

## Steps

Microseconds for one choice, the mean over all choices of the matches, best pass. "Hard" is one Sevens match with 562 choices and one Gutter Bowl match with 621. "Planner" is two Sevens matches with 1,620 choices and one Street Bowl match with 765. The state after step 2 replays 803 engine recordings and makes 278,021 recorded choices the same.

| Step | Hard Sevens, native | WebAssembly | Hard Gutter, native | WebAssembly | Planner Sevens, native | WebAssembly | Planner Street, native | WebAssembly |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TypeScript | | 67071 | | 81182 | | 1449 | | 739 |
| 0. The first port that made every choice the same | 4532 | 8770 | not measured | 10712 | 66.7 | 107 | not measured | not measured |
| 1. A command in a playout changes the match in place, and the coach answers its questions at once. Before, each command copied the match twice and ran again from its start after every answer | 3769 | 5959 | 5914 | 8362 | 61.7 | 102 | 36.5 | 55.5 |
| 2. The squares a player can reach are sets of bits, for the list of legal actions | 2889 | 4791 | 3750 | 5846 | 55.6 | 86.9 | 30.0 | 45.2 |

After step 2 the search for routes takes a fifth of the time of Hard, and allocating and copying memory takes about a seventh.

## Measure it again

`sim bench-coach <recording>...` times the native coach. `sim coach` compares every choice with the recording, and `sim coach-crew` does the same with the search split over three workers that get the match as JSON.

## Playing a single match

From `rust/` on a build machine, build the release simulator and start from the first save in a recording.

```sh
cargo build --locked --release -p sim
target/release/sim play recordings/beach-bowl-7000.jsonl.gz planner
```

`play` uses the chosen coach for every team and prints the final score and decision count. It accepts `random`, `heuristic`, `standard`, `planner`, `hard` and `legend`. The last four also accept a weights JSON file after the coach name. Use `sim weight-bounds <name>` to check a weight's range. The simulator plays without a wall-clock deadline and never starts training.

## Replaying a change

`sim replay recordings/*.jsonl.gz` checks the rules against the committed matches. `sim coverage` takes the same files and reports which rules they exercise. A coach comparison needs recordings from `scripts/rust-parity/record-coach.sh`. A pointer comparison needs the output of `scripts/rust-parity/probe-hands.ts`. Use `--full` when generating input traces to include the event and drawing logs in a failure report. Run `sim hands <trace.jsonl.gz>...` on those traces. It reports exact inputs, equivalent pictures after playback, and matching game states while a decision is open separately. A difference or a race in the reference controller fails the run.

## Native match and training comparisons, 30 December 2026

Run `node --import tsx scripts/rust-parity/simulation.mjs` from the project root on a test worker. This runs fixed fixtures only. It never updates weights, publishes results or starts a training loop.

The local simulation commands build a locked release of `sim`. Rust plays each match once from the starting teams and format or a saved opening, plus initial purchases. The report carries commands, labels, events, player stats, rule findings and a final snapshot. TypeScript converts those results to the existing recording format and checks the order of decisions. For training fixtures, Rust also records the board before a roll and the relevant player positions when it happens. The scorer uses those values with the existing roll-worth model.

Each batch worker reuses one native process. The single-request command
`sim simulate` still reads a JSON document to EOF. With `sim simulate --stream`,
send one JSON object per line. Each line starts a fresh match with its own seed,
coaches and budget. A rejected request returns an object with an `error` string
and the worker continues with the next line. Close stdin to stop the worker.

Detailed catalogue studies use a separate Rust report. It adds player positions and skill conditions before relevant commands, plus injury records at full time. Both saved traces matched TypeScript, including the observations, player losses and all 1,462 commands. Run `node --import tsx scripts/rust-parity/study.mjs` to repeat the comparison.

When both coaches use the native simulator, a supplied game provides the opening state. It stays at that position. Read the recording or use `onNativeStudy` and `onNativeRolls` to observe play. Custom JavaScript coaches and the hosted Jev coach keep their existing execution path. Set `BB_SIM_ENGINE=typescript` to run a reference game.

### Native openings on Linux

On 30 December 2026, after moving fresh game creation into Rust, the Hard
quick test (1×2 against 2×3) took 3.193 seconds in Rust and 40.091 seconds
in TypeScript on eliot. All four scores matched. Hard against Planner took
3.361 seconds across seeds 7000 and 7001 in Rust and 52.883 seconds in
TypeScript. Both recordings agreed across 1,380 commands. These are single
runs with a warm release build on a shared machine. They measure a short
experiment, not a full training round.

### Single-pass recording on Linux

The paired run on eliot used the same release binary for every native game. Timings include process startup, recording and scoring after warm-up. Other jobs shared the machine. Each row is a single sample. Compare the two columns within a row. The older M2 Max results below used different hardware.

| Work | TypeScript (ms) | Rust (ms) | Speedup |
| --- | ---: | ---: | ---: |
| Hard vs planner, Sevens, seeds 7000 and 7001 | 54,462 | 3,090 | 17.63× |
| Four mirrored planner games, Sevens | 6,851 | 1,214 | 5.64× |
| Four mirrored planner games, Gutter Bowl | 5,888 | 1,228 | 4.79× |
| Four mirrored planner games, Street Bowl | 5,321 | 1,016 | 5.24× |
| Four mirrored planner games, Beach Bowl | 5,619 | 1,083 | 5.19× |
| All 16 mirrored games | 23,679 | 4,541 | 5.21× |
| Random, one Sevens game | 190 | 62 | 3.06× |
| Heuristic, one Sevens game | 239 | 62 | 3.85× |

All eight full games matched command for command, including both Hard games. All 16 mirrored games matched the reference luck-adjusted scores and exclusion flags. A complete training round also generates candidates and updates weights. These timings cover just the game fixtures.

### Deathbowl action and skill coverage, 31 December 2026

All four teams' action and skill counts matched the reference in each game.
One Linux worker ran each seed once per engine, Rust first, using starting
rosters and a prebuilt release binary. The first Rust game includes process
startup. The next two reused the process.

| Coach and seed | TypeScript (ms) | Rust (ms) | Speedup |
| --- | ---: | ---: | ---: |
| Planner, 7 | 8,113 | 503 | 16.1× |
| Planner, 42 | 3,138 | 254 | 12.4× |
| Hard, one sample, 3 | 95,164 | 6,170 | 15.4× |

These are elapsed times to produce a coverage report for one game. The
TypeScript runner also replays the commands and checks the final state.
The Rust runner collects the counts during play. A full training round and
the phone UI have different workloads. Run the simulation comparison above
to check each team's counts for Planner seed 7 and Hard seed 3.

### Hard quick-test with custom search settings

I ran the same four games twice on the Linux worker, reversing the engine order on the second run. Wall time includes starting the command, bundling the worker and producing its output. The release executable was already built.

| Run order | TypeScript | Rust | Speedup |
| --- | ---: | ---: | ---: |
| Rust first | 49.207 s | 7.145 s | 6.89× |
| TypeScript first | 55.833 s | 5.031 s | 11.10× |
| Mean wall time | 52.520 s | 6.088 s | 8.63× |

Both pairs returned the same four adjusted scores and kept the unit. The second run included the later HUD and study changes. Other jobs shared the machine, so the two samples cannot isolate the effect of run order. They measure how quickly the command runs. Four games cannot establish which coach plays better.

```sh
BB_SIM_ENGINE=rust node --import tsx scripts/coach/quick-test/run.ts --coach hard --shape 1x2 --against-shape 2x3 --games 4 --play-all --workers 1 --game-type sevens --seed 17 --out sim-results/hard-rust.json
BB_SIM_ENGINE=typescript node --import tsx scripts/coach/quick-test/run.ts --coach hard --shape 1x2 --against-shape 2x3 --games 4 --play-all --workers 1 --game-type sevens --seed 17 --out sim-results/hard-typescript.json
```

### Earlier run with a TypeScript replay

One pass on the M2 Max, in milliseconds. Each pair uses the same inputs. The release build and initial warm-up are excluded, launching the simulator and recording its match are included. These small samples are useful for estimating iteration time. They do not measure a complete training round or playing strength.

| Work | TypeScript | Native path | Ratio |
| --- | ---: | ---: | ---: |
| Hard vs planner, Sevens, seeds 7000 and 7001 | 17,584 | 1,270 | 13.85× |
| Four mirrored planner games, Sevens | 2,485 | 730 | 3.40× |
| Four mirrored planner games, Gutter Bowl | 2,105 | 723 | 2.91× |
| Four mirrored planner games, Street Bowl | 1,755 | 617 | 2.84× |
| Four mirrored planner games, Beach Bowl | 1,943 | 653 | 2.98× |
| All 16 mirrored games | 8,288 | 2,723 | 3.04× |
| Random, one Sevens game | 61 | 68 | 0.90× |
| Heuristic, one Sevens game | 88 | 91 | 0.97× |

Hard played Human against Orc with no deadline. The two full recordings matched across 760 and 620 commands. The training fixtures used the same weight parser and four-leg unit as the training workers, with pickup weights 47 and 43 and unit 17. All scores and exclusion flags matched. The training loop tunes the planner. Hard search uses the planner, and a Hard benchmark measures the additional search work directly.
