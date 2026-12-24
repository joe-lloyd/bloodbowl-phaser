# What a roll is worth

A study compares two coaches over thousands of games, and most of what separates two games is dice. Each roll's chance is known before it lands, so success minus chance averages zero whatever either coach does. Taking a weighted sum of those surprises off the result leaves the comparison unbiased and much quieter, whatever the weights.

The weight may use anything known before the dice land. `trees.json` holds boosted trees that price one roll from thirteen facts in `scene.ts`: what is rolled and how likely it is, whether the ball carrier rolls it, how far from the ball, the turns left, the lead, who holds the ball and whose turn it is, how far the ball is from each end zone, how many players have acted, the movement left and the re-rolls. The scene is read before each command, so it never knows an outcome.

- `rolls.ts` watches a game and reports every roll with its exact chance. A block counts as two rolls: whether the defender goes down, and whether the attacker does.
- `worth.ts` walks the trees. `luck.ts` in the catalogue study adds up chance times worth and success times worth as the `Worth` tally of each side, and every study report has it as `luck:Worth`.
- `score.py`, the training loop's step and its early stop all take that tally off the result.

On four December studies the trees never saw, one of each game type, the same error takes 1.68 times fewer games than the plain result needs. The weights per roll type that did this job before, now only used for reports without the `luck:Worth` column, save 1.27 times.

## Fit the trees again

Collect in the tree that played the games, because a replay must end where the game did. Each `--shard` is one process:

```sh
pnpm exec tsx scripts/coach/roll-worth/collect.ts <study folder> ... --out rolls/lab --shard 0/4
python3 scripts/coach/roll-worth/fit.py rolls/lab --reports <report folder> ...
```

`fit.py` needs numpy. It holds out a fifth of the pairs and prints how many times fewer games the trees need on them. It writes the labs into `trees.json`, and `score.py` refuses those labs, because their luck was fitted to their own results.
