# Results, 5 Dec 2026

Stopped at the decision gate. Nothing changes in the game.

## Data and training

919,187 hand-over rows from 273 Hard-vs-Hard games at 4 samples, all four game types, seeds from 3,800,000,000. Seeds ending in 0 are the test set, seeds ending in 1 choose the epoch. One shape trains in about 10 seconds on an RTX 3090.

Held-out RMSE in predicting the score where today's playout stops, 99,951 test rows:

| Scorer | All | Our carrier with 2+ opponents within 6 |
| --- | --- | --- |
| Today's linear score | 0.351 | 0.378 |
| Linear refit to the same target | 0.250 | 0.233 |
| Shared-weight network, 21.8k parameters | 0.234 | 0.214 |

A 72k-parameter shared network matched the small one, and a 657k-parameter flat network overfitted.

## Decision gate

540 held-out declarations with at least two searched options. The reference is a 32-sample Hard search with the full reply. All arms use 8 samples and the same dice.

| Arm | Agrees with reference | Mean time (hasaki) |
| --- | --- | --- |
| Full reply | 0.619 ± 0.041 | 4.00 s |
| Cut at the hand-over, network | 0.580 ± 0.042 | 1.21 s |
| Cut, today's linear weights | 0.591 ± 0.041 | 1.16 s |
| Cut, linear refit | 0.596 ± 0.041 | 1.14 s |

Paired differences: network minus full −0.039 ± 0.047, network minus today's linear −0.011 ± 0.041, network minus refit −0.017 ± 0.039. The pass rule needed the network to match the full reply and clearly beat today's linear cut. It did neither, so no lab ran.

The untested follow-up is an equal-time arm: cut and score with the network at about 24 samples, which costs what the full reply costs at 8.
