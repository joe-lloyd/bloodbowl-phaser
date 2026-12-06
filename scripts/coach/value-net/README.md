# Hand-over value for Hard's playouts

Hard's playouts stop when its turn passes to the opponent (`SearchBudget.cutAtHandOver`). The board at that moment is scored with `HAND_OVER_WEIGHTS` in `src/simulation/ai/evaluationWeights.ts`: the 24 features of the position score, refitted to predict the `evaluate` score at the point where the full playout, with the opponent's whole reply, would have stopped. These tools collect the boards, fit the weights, and also train networks on the same boards for comparison. The results are in `RESULTS.md`.

## Collect

```sh
pnpm exec tsx scripts/coach/value-net/collect.ts --game-type sevens --seed 3800000000 --games 25 --out data/sevens/w0
```

Plays Hard against Hard with full replies at `--samples` (default 4). For every playout that hands over, it logs the encoded board at the hand-over, the score where the playout stopped, the linear score and the 24 features at the hand-over, the seed and the turn. The encoding in `valueEncoding.ts` holds up to eight players a side with square, characteristics, status, ball, tackle zones, nearby players and 40 skill bits, plus the ball, turns, score, re-rolls, game type and venue. Every tenth declaration's position goes to `roots.jsonl`. A shard resumes: seeds already in `games.jsonl` are skipped. Seeds ending in 0 are held out for testing, and seeds ending in 1 choose the training epoch.

Each game logs about 3,600 rows of 1,001 bytes and takes 1.5 to 8 minutes a worker, so run it on the simulation hosts.

## Refit and retrain

```sh
VALUE_NET_HOST=<cuda host> scripts/coach/value-net/retrain.sh <data dir> [shapes]
```

Copies the rows to the training host, runs `train.py` there, copies `refit.json` and the report back to `sim-results/value-net-training/`, and writes the refitted weights into `HAND_OVER_WEIGHTS` with `apply_refit.py`. The host runs Windows with PyTorch in a venv at `%USERPROFILE%\value-net\venv`. Pass `shapes`, for example `deepsets-32x64,flat-512`, to train networks beside the refit and compare their held-out error.

Then prove the new weights in a Hard lab before they ship.

## Lab

`policy-study/run.ts --candidate hard --opponent hard --hand-over-cut --candidate-hard-samples 12 --hard-samples 4` plays the candidate's Hard with the cut at 12 samples against the frozen Hard with full replies at 4, which is equal time.
