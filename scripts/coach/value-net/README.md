# Value network for Hard's playouts

Hard scores each option by playing it out: our turn, then the opponent's whole reply with the planner on both sides, until our next turn starts. The reply is about two thirds of the playout. With `SearchBudget.valueNet` on, a playout stops when our team hands over, and a small network scores that board instead. It predicts the `evaluate` score at the point where the full playout would have stopped. A playout that ends during our turn, by a score or a phase change, is scored as before. Deathbowl and any game type the network was not trained on keep the full playout.

The network reads the encoding in `src/simulation/ai/valueEncoding.ts`: up to eight players a side with square, characteristics, status, ball, tackle zones, nearby players and 40 skill bits, plus the ball, turns, score, re-rolls, game type and venue. Each side's players go through one shared pair of layers, summed and maxed, then a head adds the 24 linear features and the linear score. The forward pass in `valueNet.ts` uses only addition, multiplication and `max`, in a fixed order, so every machine gets the same number. The weights are in the generated `valueNetWeights.ts`.

## Collect

```sh
pnpm exec tsx scripts/coach/value-net/collect.ts --game-type sevens --seed 3800000000 --games 25 --out data/sevens/w0
```

Plays Hard against Hard at `--samples` (default 4) and logs, for every playout that hands over, the encoded board at the hand-over, the score where the playout stopped, the linear score and features at the hand-over, the seed and the turn. Every tenth declaration's position goes to `roots.jsonl` for the gate. A shard resumes: seeds already in `games.jsonl` are skipped. Seeds ending in 0 are held out for testing, seeds ending in 1 for validation.

## Train

```sh
VALUE_NET_HOST=<cuda host> scripts/coach/value-net/retrain.sh <data dir>
```

Copies the rows to the training host, runs `train.py` there, and copies the weights and the test probe back. `train.py` also fits the linear model to the same target and reports held-out error for every model it trains. Then run `pnpm exec vitest run __tests__/simulation/value-net.test.ts`, which checks the TypeScript forward pass against the trained network.

## Gate

```sh
pnpm exec tsx scripts/coach/value-net/gate.ts --roots <data dir> --out gate.jsonl --per-type 130 --refit out/refit.json
```

For held-out declarations, compares a 32-sample Hard search with 8-sample searches that play the full reply, cut at the hand-over and score with the network, cut and score with the linear weights, and cut and score with the refitted linear weights. It records each pick and its time. `--shard i --shards n` splits the work.

## Lab

`policy-study/run.ts --candidate hard --opponent hard --hand-over-cut --candidate-hard-samples 12 --hard-samples 4` plays the candidate's Hard with the cut at 12 samples against the frozen Hard at 4.
