# Results, 28 Dec 2026: Deathbowl, fitted inside a position

The same fit as the day before, on four teams. Data: 145 matches of Hard at 4 samples with the new point prices, one declaration in twenty or forty, the planner's eight best plays, 6 samples each, played on by the planner until our second next turn ended: 49,380 boards, 1,220 positions. Label: our points minus the average rival's, over 10. Ridge 300 on standardised features, five folds by match. The scripts are on the branch `t3/deathbowl-experiment`.

| Score | Explains, held-out matches | Agreement with the true order of the plays |
| --- | --- | --- |
| Shipped weights of 11 December | 18.7% | 0.68 (0.54 to 0.85) |
| Same features, refitted | 20.4% | 0.71 |
| With the average rival | 20.6% | 0.72 |
| With the fight over both balls too (shipped) | 20.8% | 0.74 (0.60 to 0.91) |
| With who can be hit next turn too | 20.9% | 0.74 |

The agreement compares the mean score of a play on half of its samples with what followed on the other half, corrected for the dice in both. It says more about the choice than the share explained, which is mostly the luck already on the board.

# Results, 27 Dec 2026: weights fitted inside a position

Hard's list was not the bottleneck. Ten plays on 8 samples beat four on 24 by Hard's own score, and gained +0.45 ± 2.45 points in a hundred over 528 real games. So the score that judges the end of a turn was refitted to what happened next.

Data: 160 games of Hard at 4 samples, all four game types. One declaration in eight, the planner's ten best plays, 16 samples each, played on by the planner to half time: 196,662 boards where our turn ended. Fit: least squares on differences inside a position, ridge 1000 on standardised features, five folds by game. The scripts are on the branch `t3/end-turn-truth-experiment`.

| Score | Share of the differences it explains, held-out games |
| --- | --- |
| Shipped weights of 11 December | 7.0% |
| Same features and 13 about the ball, refitted | 8.3% |

A network trained on the same boards was no better.

## Hard lab

Finished code against main at 625b58b7a, each at the game's own budget without the deadline, 312 games a game type, seeds 3,960,000,000 (Sevens), 3,961,000,000 (Street), 3,962,000,000 (Gutter) and 3,963,000,000 (Beach). Points in a hundred, candidate against frozen, net of luck, with 95% intervals.

| Pooled | Sevens | Street | Gutter | Beach |
| --- | --- | --- | --- | --- |
| +4.46 [+2.91, +6.08] | +2.34 [−0.71, +5.43] | +2.92 [−0.51, +6.57] | +6.04 [+2.93, +9.25] | +6.57 [+3.61, +9.57] |

It won 523 games, drew 329 and lost 396, with 1,273 touchdowns against 1,019, and thought for 0.93 times as long. Every team-feature bucket gains, so none is wholly below zero. It passes the ship rule.

## What to know before the next refit

- The first 20 games made the gain look three times as large. Hold out whole games, and collect 100 or more before you believe a fit.
- Turns left and who receives next move together. With both in the fit, the restart got the wrong sign, so turns left stays at 0.
- `HAND_OVER_RESTART` counts in both halves now.

# Results, 11 Dec 2026: the clock, who is gone, and drives that end in the playout

Measured on Hard searches where every shortlisted option was played on four shared seeds past the cut, to the half end and the final whistle: 5,816 searches and 763,000 boards from 141 Hard-against-Hard games over the four two-team game types, plus 742 searches from 32 fresh games held out to check the result.

## What was wrong

- The cut had no clock. On the opponent's turn the board reads no turns left, so the cut paid for our carrier's square on our last turn of the half. Regressing the cut's error on option differences, that term came out at -0.44 (t -17).
- Players out counted alike, whoever they were and however much of the match they would miss. Against the final whistle their players gone were under-valued by +0.14 (t +3.6) and ours by -0.18 (t -3.4).
- A playout that stopped before the cut was scored by `evaluate`, on a more generous scale. Final lead minus score: -0.40 when we scored, -0.08 to -0.13 when the chosen answer itself ended our turn, against +0.01 for a hand-over. `scorePlayout` read whose turn it was after the opening command, so an answer that turned over at once (take the Both Down, decline Wrestle, bite nobody) never reached the cut.

## The fix

1. Cut at once when the opening command ends our turn.
2. Score a drive that ends inside the playout on the cut's scale: a drive-over term, and who receives a second-half restart times the turns left. In the first half who receives the restart was worth nothing (fit +0.005). A finished match scores its final lead.
3. Five features: goneOurs and goneTheirs (value per 100,000 times the halves missed: the rest of this half, plus the second half for a casualty or for a knocked-out player who fails his return roll), and oursAtEnd, oursInReachAtEnd and oursToGoalAtEnd, which cancel our carrier's square once our last turn of the half is spent.

The weights are fitted to the final-whistle lead, the scale `evaluate` was fitted to.

## Offline

Each part on the held-out games (S0 today, S1 the early cut, S2 the drive-over scoring, S3 the refit). Final lead minus score:

| Playout ended by | S0 | S2 | S3 |
| --- | --- | --- | --- |
| Our touchdown | -0.241 | -0.036 | -0.065 |
| A drive end without a score | -0.122 | +0.040 | +0.065 |
| A hand-over | -0.037 | -0.037 | -0.004 |

Squared error on option differences, S3 against S0, per search: -0.003 (-0.011 to +0.005) against the final whistle and -0.005 (-0.011 to +0.001) against the half end. The new score changes Hard's pick in about 10% of searches.

- Gap boards, 200 shared seeds each: Wrestle and the Bloodlust bite are fixed (Hard takes them on 20 of 20 seeds). Brawler is not: the cut puts the re-roll's board about 0.3 below where its playouts end.
- End-of-turn fouls (O-F's boards): the cut's lean towards the foul in Sevens, +0.098 (+0.001 to +0.195) against the half end, was the early-stop bug, because the end-turn option ends our turn at once. With the early cut it is +0.025 (-0.027 to +0.078).
- Coach time per decision, 880 paired positions against main, 24 samples, no deadline: 0.82 of main by geometric mean (0.78 to 0.86), every game type below 0.89, because a turnover no longer plays the opponent's whole turn.

## Hard lab

Candidate ec5191167 against main f2a91be6e, Hard against Hard at four samples, fresh seeds 3,857,100,000 (Sevens), 3,857,200,000 (Street), 3,857,300,000 (Gutter) and 3,857,400,000 (Beach). Points share, candidate minus frozen, halved, net of luck, with 95% intervals. The full run stopped after 15 pairs per game type, when the stopping rule put the chance of a full run at or above zero at 0.973.

| Stage | Games | Pooled | Sevens | Street | Gutter | Beach |
| --- | --- | --- | --- | --- | --- | --- |
| Pilot, 10 pairs | 320 | +2.19 (-1.47, +6.10) | +2.00 | +4.61 | +4.13 | -1.98 |
| Full, 15 pairs | 480 | +2.33 (-0.61, +5.43) | +1.00 (-4.43, +6.70) | +4.25 (-2.94, +12.13) | +4.04 (-1.91, +10.17) | +0.04 (-5.38, +5.12) |

No team-feature bucket is wholly below zero. It passes the ship rule.

# Results, 5 and 6 Dec 2026

Hard now cuts its playouts at the hand-over, scores the board with the refitted linear weights, and plays 24 samples in the same 1.5 s. A network trained for the same job predicted better but chose worse, so the game has no network code.

## Data and training

919,187 hand-over boards from 273 Hard-against-Hard games at 4 samples, all four game types, seeds from 3,800,000,000. Games are held out whole. In this run the collector's signed seed column shifted the split: the test set was the seeds ending in 6 and the epoch was chosen on seeds ending in 7, not 0 and 1 as intended. `train.py` now reads the seed as unsigned. On an RTX 3090 one network shape trains in about 10 seconds.

Held-out RMSE in predicting the score where the full playout stops, 99,951 test rows:

| Scorer | All | Our carrier with 2+ opponents within 6 |
| --- | --- | --- |
| Today's linear score | 0.351 | 0.378 |
| Linear refit to the same target | 0.250 | 0.233 |
| Shared-weight network, 21.8k parameters | 0.234 | 0.214 |

A 72k-parameter shared network matched the small one, and a 657k-parameter flat network overfitted. Most of the gain comes from the target: today's score was fitted to boards at the start of a turn.

## Decision gate

540 declarations with at least two searched options, from the games with seeds ending in 0 and 1. Because of the shifted split, those games were in the training set of both the refit and the network, so this gate is not a held-out test. A 25-weight linear refit can barely fit its training games; the network could, which would flatter it, and it still chose worse. The lab below uses fresh seeds that no training saw. The reference is a 32-sample Hard search with the full reply. Arms share their dice.

| Arm | Agrees with reference | Mean time (hasaki) |
| --- | --- | --- |
| Full reply, 8 samples | 0.619 ± 0.041 | 4.0 to 4.2 s |
| Cut, network, 8 samples | 0.580 ± 0.042 | 1.21 s |
| Cut, today's linear weights, 8 samples | 0.591 ± 0.041 | 1.16 s |
| Cut, linear refit, 8 samples | 0.596 ± 0.041 | 1.14 s |
| Cut, linear refit, 24 samples | 0.619 ± 0.041 | 3.02 s |
| Cut, network, 24 samples | 0.585 ± 0.042 | 3.19 s |

At equal samples the cut gives up about four points of agreement. At equal time the refit matches the full reply exactly, paired difference +0.000 (−0.050 to +0.050), and the network trails it by 0.033. Agreement with a full-reply reference leans towards the full-reply arm, so the tie favours the cut.

## Policy lab

Candidate Hard with the cut at 12 samples against frozen main's Hard with full replies at 4. Points share, candidate minus frozen, halved, with 95% intervals. Seeds 3,892,500,000 (Sevens), 3,892,600,000 (Street), 3,892,700,000 (Gutter) and 3,892,800,000 (Beach).

| Stage | Games | Pooled | Sevens | Street | Gutter | Beach |
| --- | --- | --- | --- | --- | --- | --- |
| Pilot, 10 pairs | 320 | +2.97 (−1.88, +7.81) | +3.75 | +11.25 | −0.62 | −2.50 |
| Full, 39 pairs | 1,248 | +0.24 (−1.92, +2.36) | +0.32 (−3.80, +4.31) | +3.53 (−0.51, +7.85) | −1.44 (−6.44, +3.26) | −1.44 (−5.40, +2.39) |

Luck-adjusted, the full run is +0.73 (−1.25, +2.76) pooled. No team-feature bucket is flagged. It passes the keep rule: the pooled interval spans zero and no game type is wholly below zero.

## Deathbowl, 11 Dec 2026

Deathbowl's Hard had no cut: its playouts ran through all three rivals' turns, and under the 1.5 s deadline it lost to Standard on the four-seat bench, place gain −0.16 (−0.34, +0.03) over 40 paired seeds. 82% of its searches passed 1.5 s; with no deadline the median search took 17 s.

**Data.** `collect.ts --game-type deathbowl`: 20 four-seat matches with Hard in every seat at 4 samples, 140,379 rows, one per playout where our turn passes to the next rival, labelled with the score after all three rivals' turns. Each row keeps its board; `refeature.ts --check` rebuilt every one with no feature differing.

**Fit.** `refit.py`, games with seeds ending in 0 held out (8 matches, 57,808 rows):

| Scorer | Held-out RMSE | Bias |
| --- | --- | --- |
| `evaluate` at the hand-over | 0.541 | +0.370 |
| Linear refit, 24 features | 0.363 | +0.051 |
| Linear refit, 30 features (shipped) | 0.362 | +0.047 |

**Bench.** `four-seat-bench.ts --paired --coach hard --vs hard-full`: two seats of Hard with the cut against two of Hard without it, both at the game's budget (24 samples, 1.5 s deadline with the time bank), work Mac M5 Pro, 8 workers. Place gain is the cut side's mean place advantage, interval over seeds.

| Run | Seeds | Place gain | Time per decision, cut / full | Searches over 1.5 s, cut / full | Stopped by the deadline, cut / full |
| --- | --- | --- | --- | --- | --- |
| 24-feature fit, before main's drive-over scoring | 32 | +0.71 (+0.45, +0.97) | 362 / 532 ms | 33% / 80% | 23% / 77% |
| 30-feature fit on main (shipped) | 32 | +0.57 (+0.33, +0.82) | 288 / 532 ms | 23% / 81% | 14% / 78% |

With no deadline the cut Hard's median search takes 0.45 s (p90 3.0 s, max 74 s), against 17 s before. Against Standard with no deadline it was level over 8 paired seeds, 0.00 (−0.81, +0.81); that sample is too small to rank them.
