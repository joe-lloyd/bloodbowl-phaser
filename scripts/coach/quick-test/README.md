# Quick weight test

Plays real games between a changed coach and today's, in all four game types, and says how many points in a hundred the change is worth. A win counts 1 and a draw a half, net of dice luck.

```sh
echo '{ "cageKeep": 10 }' > ~/try.json
foreman run sim --threads 8 --memory 6 --with ~/try.json -- \
  pnpm exec tsx scripts/coach/quick-test/run.ts --weights ~/try.json
```

| Coach | Games | Time on 8 laptop threads | Margin |
| --- | --- | --- | --- |
| `--coach planner`, the default | 12,800 | about 20 minutes | ± 0.5 points |
| `--coach hard`, at 4 samples | 1,248 | about 35 minutes | ± 1.7 points |

- A weight at the top level of the file counts in every game type, also where the shipped game type sets its own. `gameTypes` and `rosters` work as in any weight file. What the file does not name stays as shipped.
- `--against other.json` plays against another file instead of the shipped weights.
- `--shape 8x10` gives the changed Hard 8 samples on 10 plays, and `--against-shape 24x4` sets the other side. Both need `--coach hard`. Without `--weights` only the shape changes.
- A run stops by itself once its first line is clear: when the lead so far would still be clear if every game left came out even. `--play-all` plays every game, for the lines per game type or an exact size, because a run that stopped early makes the change look somewhat larger than it is.
- The `thinking` line compares the seconds each side thinks in a game, on one thread.
- `--game-type sevens` plays one game type. `--games` sets the number of games.
- Each line is 95% sure on its own, so with five lines one is wrong in about every fifth run. Trust the first line most.
- Every run draws new dice unless `--seed` names them. Confirm the best of several tries with another run: the winner of many noisy runs looks better than it is.

It is a screen. A change ships on the [ship rule](../policy-study/README.md#score-a-lab-by-the-ship-rule).

## What stopping early costs

The rule looks after 20 pairings and then every 5, and asks for 2.24 standard errors of the full run instead of 1.96, so many looks do not add up to a false winner. A pairing is four games. In 20,000 simulated runs of 78 pairings:

| Real difference, in standard errors of the full run | Games played | Answers that differ from the full run |
| --- | --- | --- |
| none | 99% | 0.9% |
| 2, a close call | 88% | 1.2% |
| 4 | 59% | 0.1% |
| 7 | 35% | none |

## Does it hold for Hard?

On 24 December 2026 four large changes were played by both coaches:

| Change | Planner, 2,080 games each | Hard, 312 games each |
| --- | --- | --- |
| Turnovers priced 4 times as high | -5.0 ± 1.2 | -3.9 ± 3.1 |
| Moving up and picking up at a fifth | -7.5 ± 1.2 | -6.5 ± 4.1 |
| Cage and cover at a tenth | -1.5 ± 1.4 | -4.3 ± 3.1 |
| Every weight 2.7 times up or down at random | -4.9 ± 1.2 | -3.9 ± 2.9 |

That shows the planner finds large losses that also cost Hard. It does not show that a gain under a point carries over, so check a small gain at Hard too.

## Scoring only the changed decisions

The first idea was to ask both coaches for every decision of a game and to play out only the ones where they differ. The code is on the branch `t3/decision-scoring-experiment`. Computer time to reach the same margin, against playing real Hard games:

| Playouts end | Four large changes | A small change, every weight 1.2 times up or down |
| --- | --- | --- |
| after the turn | 2 to 9 times less, but it called the cage change harmless | 16 times less |
| after the reply | 1 to 3 times less, and it matched the real games within the margins | 5 times less |
| a turn later | no less | 2 times less |

It does not pay for a large change, nor for the planner, whose games are cheap.

For the small change at Hard, playouts to the end of the reply were checked against real games on 26 December 2026. The saving held, but the answer did not:

| Method | Games | Points in a hundred |
| --- | --- | --- |
| Changed decisions only | 883 | -0.5 ± 0.5 |
| Real Hard games | 2,336 | -2.5 ± 1.2 |

It took 5.0 times less computer time for the same margin (95% interval 4.2 to 5.9), but the two results are 2.0 ± 1.3 points apart. The runs stopped early and cover one change. Do not use the shortcut to judge a change; play real Hard games.
