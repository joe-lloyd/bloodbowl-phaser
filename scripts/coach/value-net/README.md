# Hand-over value for Hard's playouts

Hard's playouts stop when its turn passes to the opponent (`SearchBudget.cutAtHandOver`), including when the chosen answer itself ends the turn. The board at that moment is scored by `handOverScore`, with `HAND_OVER_WEIGHTS` in `src/simulation/ai/evaluationWeights.ts`: the position score's features, plus who each side has lost (each player's value times the halves he will miss) and our carrier's square, which stops counting once our last turn of the half is spent. A drive that ends inside the playout, on a touchdown or at the half end, is scored by `driveOverScore`: the same score with a drive-over term, plus who receives the next kick-off times the part of the half that is left (`HAND_OVER_RESTART`), and the final lead once the match is over. Since 27 Dec 2026 the weights are fitted to the lead at half time, on the differences between the plays of one position. From 11 Dec they were fitted to the lead at the final whistle, and before that to the `evaluate` score where the full playout would have stopped. These tools collect the boards, fit the weights, and also train networks on the same boards for comparison. The results are in `RESULTS.md`.

## Collect

```sh
pnpm exec tsx scripts/coach/value-net/collect.ts --game-type sevens --seed 3800000000 --games 25 --out data/sevens/w0
```

Plays Hard against Hard with full replies at `--samples` (default 4). For every playout that hands over, it logs the encoded board at the hand-over, the score where the playout stopped, the linear score and the 24 features at the hand-over, the seed and the turn. The encoding in `valueEncoding.ts` holds up to eight players a side with square, characteristics, status, ball, tackle zones, nearby players and 40 skill bits, plus the ball, turns, score, re-rolls, game type and venue. Every tenth declaration's position goes to `roots.jsonl`. A shard resumes: seeds already in `games.jsonl` are skipped. Seeds ending in 0 are held out for testing, and seeds ending in 1 choose the training epoch.

Each game logs about 3,600 rows of 1,001 bytes and takes 1.5 to 8 minutes a worker, so run it on the simulation hosts.

`--game-type deathbowl` plays a four-seat match with Hard in every seat. A Deathbowl playout hands over once, when our turn passes to the next rival, and its label is the score after all three rivals' turns.

Each row also keeps its board: `boards/<seed>.br` holds the hand-over snapshot and turn state, brotli-packed per search, and `boards/<seed>.base.json` one match save for the rosters. `features.json` names the feature columns of `Y.f32`.

## Recompute features

```sh
pnpm exec tsx scripts/coach/value-net/refeature.ts --data <collect dir> --out <dir> [--every 10] [--check]
```

Rebuilds every stored board and writes `Y.f32`, `K.i32` and `features.json` with today's `FEATURES`, so a changed feature list refits without collecting again. `--check` fails if a feature both lists share differs from the logged value.

## Refit with numpy

```sh
python3 scripts/coach/value-net/refit.py <data dir> <out dir>
python3 scripts/coach/value-net/apply_refit.py <out dir>/refit.json src/simulation/ai/evaluationWeights.ts DEATHBOWL_HAND_OVER_WEIGHTS
```

Holds out the games whose seed ends in 0, fits the features named in `features.json` to the label, and reports held-out error and bias against `evaluate` at the hand-over. It needs no PyTorch, and `train.py` uses the same fit.

## Refit and retrain

```sh
VALUE_NET_HOST=<cuda host> scripts/coach/value-net/retrain.sh <data dir> [shapes]
```

Copies the rows to the training host, runs `train.py` there, copies `refit.json` and the report back to `sim-results/value-net-training/`, and writes the refitted weights into `HAND_OVER_WEIGHTS` with `apply_refit.py`. The host runs Windows with PyTorch in a venv at `%USERPROFILE%\value-net\venv`. Pass `shapes`, for example `deepsets-32x64,flat-512`, to train networks beside the refit and compare their held-out error.

Then prove the new weights in a Hard lab before they ship.

## Decision gate

```sh
pnpm exec tsx scripts/coach/value-net/gate.ts --roots <data dir> --out gate.jsonl --per-type 300 --refit refit.json
```

For held-out declarations from `roots.jsonl`, compares a 32-sample Hard search with 8-sample searches that play the full reply, cut at the hand-over and score with the network, with today's linear weights, or with the refitted weights. `--equal-time 24` instead plays the full reply at 8 samples beside the network and the refit at 24. It records each pick and its time, and resumes from its output. `--shard i --shards n` splits the work. Each process holds about 1.2 GB.

`valueNet.ts` is the network's forward pass in TypeScript, with the weights `train.py --export` writes to `valueNetWeights.ts`. It uses only addition, multiplication and `max`, in a fixed order, so every machine gets the same number. `__tests__/simulation/value-net.test.ts` checks it against the trained network.

## Lab

The cut's lab played the candidate's Hard with the cut at 12 samples against the frozen Hard with full replies at 4, which is equal time. It used a `--hand-over-cut` flag, since removed: `policy-study/run.ts` now gives each Hard side its own tree's cut.
