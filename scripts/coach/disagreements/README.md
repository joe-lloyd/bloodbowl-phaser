# Coach disagreements

Finds boards where the planner and a deep search disagree. The planner is the coach every level plays. A deep search plays each option out many times, so on a board where the two disagree, the planner is probably missing a factor or pricing it wrong. Grouping many such boards shows what to price next.

Each seed plays one planner-against-planner match. The game type comes from the seed: seed mod 4 picks Sevens, Street, Gutter or Beach Bowl, and the pairing is `pairingFor(seed / 4)`, as in the [coverage command](../action-coverage/README.md). During the match the miner keeps `--per-game` declaration boards, drawn uniformly from every declaration with two or more players to choose from, so every turn and both halves are covered. After the match, for each board it:

1. Takes the planner's top `--options` priced activations, 10 by default. The first is the planner's own choice.
2. Plays each one out on `--samples` dice seeds, 64 by default, with the same seeds for every option. A playout is Hard's: the planner plays the rest of our turn and the opponent's reply, and `evaluate` scores the board. It records each option's mean and spread.
3. Takes the rival with the best mean. If it beats the planner's choice, it plays both again on 64 fresh seeds, so the gap is not measured on the seeds that picked the rival. A board is a clear disagreement when that fresh gap is more than twice its standard error.
4. Describes the board without roster names: the action kinds and dice of the planner's choice and the search's, how many players have acted and how many still can, the ball, the carrier's distance to the end zone, the lead, the turns and re-rolls left, and the side's team: each player's number, stats and skills.

```sh
pnpm exec tsx scripts/coach/disagreements/run.ts --games 100 --seed 0 --workers 4 --out sim-results/disagreements/boards.json
pnpm exec tsx scripts/coach/disagreements/report.ts sim-results/disagreements/boards.json --out sim-results/disagreements/report
```

`--game-type sevens` keeps one game type. The report takes any number of result files, such as the fleet's shares. It groups the clear disagreements by the planner's action, the search's action, the ball and how many players are still to act, ranks the groups by count times mean gap, and draws the largest-gap board of each. Below, it gives the rate of clear disagreements by game type, by the planner's action, by board state and by team-feature bucket. `buckets.py` puts each team in its buckets with `team_features` from the lab's `report.py` and `bucket_of` from `score.py`, so the miner uses the ship rule's buckets, not a copy. The report needs `python3`.

Deathbowl is left out: its four seats need another playout and score.

## Reprice the saved boards

A mined file keeps what each board looked like, not the board itself. `positions.ts` replays the mined matches and saves every board that became a lesson, one JSON array per match. Run it on the commit that mined the file: a later engine can play the same seeds into other boards. `reprice.ts` then asks the current planner for its choice on every saved board and judges that choice by the saved search:

- **best**: it is the option with the best mean.
- **noise**: its mean is within two standard errors of the best, from the two options' spreads over the shared seeds. The planner's old choice counts as noise unless the miner clearly beat it on fresh seeds.
- **worse**, or **unknown** when the choice is outside the saved options.

It prints agreement, the share of best or noise, before and after, for each group: the planner moved or blocked where the search blitzed, it blitzed where the search blitzed another way, a control where the planner's choice had the best mean and was not a blitz, and the rest. The boards split in two halves by `seed / 4`, so each game type is in both: choose a change on `tune` and report `held-out`. The last column is the mean of the new choice's saved mean minus the old choice's, with a 95% interval. The planner picks without seeing the playouts' dice, so over all boards it estimates the change in touchdowns per decision. A group's row is biased by how the group was chosen: a control row can only lose.

```sh
pnpm exec tsx scripts/coach/disagreements/positions.ts --games 3040 --seed 100000 --workers 4 --out sim-results/disagreements/positions.jsonl
pnpm exec tsx scripts/coach/disagreements/reprice.ts --positions sim-results/disagreements/positions.jsonl boards-1.json boards-2.json
```
