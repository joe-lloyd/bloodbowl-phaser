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
