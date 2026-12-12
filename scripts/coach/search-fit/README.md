# Fit the planner's weights to the deep search

Hard plays each of the planner's top options out a few times and keeps the best. Where it overrules the planner, the planner priced something wrong. This folder fits the planner's weights so that its own ranking agrees with a deep search, learning from every searched board instead of from game results.

Labels are never Hard's pick. At 4 samples Hard overrides its planner on noise in about 7% of searches, so the labels are a teacher's means: 128 shared-seed playouts per option, with each pair's paired standard error, and the teacher's best rival measured again against the planner's pick on 128 fresh seeds.

## Log

```sh
pnpm exec tsx scripts/coach/search-fit/log.ts --games 700 --seed 3700000 --workers 10 --out sim-results/search-fit/boards.jsonl
```

Each seed plays one planner match. Seed mod 4 picks Sevens, Street, Gutter or Beach Bowl. Six open declarations a match are kept at random. For each board the log holds the board as a save, the planner's top 8 (`--options`), the teacher's means and pairs (`--samples`), Hard's own pick at `--hard-samples 4`, and each option's price with every free weight scaled by 1.1 in turn. A part file per seed is kept, so a stopped run resumes.

## Fit

```sh
pnpm exec tsx scripts/coach/search-fit/sense.ts --boards boards.jsonl --shard 0/4 --weights w1.json --out rows-0.jsonl
pnpm exec tsx scripts/coach/search-fit/fit.ts rows-*.jsonl --weights w1.json --out w2.json
```

`sense.ts` prices every board at the weights in `--weights` (a file of multipliers on today's weights, none means today's) and writes the sensitivity rows. `--picks` skips the rows and only prices, to measure a finished fit. The logger's own rows serve as the first round.

`fit.ts` fits on the `tune` half (seed / 4 even) and reports the `held-out` half. It treats each option's price as linear in the log of each weight, and minimises a pairwise logistic loss over every labelled pair, weighted by how sure the teacher is of that pair, plus a pull back to today's weights. It moves no weight by more than x1.5 per round. The pull's strength is chosen on an inner split of the tune half. `--pairs best` keeps only the pairs against the teacher's best option. It prints agreement, unknown picks, regret in touchdowns per decision and the Hard-match rate before and after, and the paired regret change by game type. "After" is a linear prediction; the next `sense.ts` pass prices it exactly.

Free weights are every non-zero weight in `src/simulation/ai/weights.ts` except touchdown, the scale, and the odds floors safeScore, safeMove, pickupMin and sureBlock and the kick target kickDepth. The floors only change tiers, so the price has no slope in them.

A round is: sense at the current weights, fit, repeat about three times. Then write the multipliers into `weights.ts` (DEFAULT_WEIGHTS and every GAME_TYPE_WEIGHTS entry), and log again on that commit, because the teacher's playouts run the planner and its labels move with it.

`labels.ts` turns the coach-disagreements miner's lessons and `positions.ts` boards into the same format, for a dry run on old data.
