# Planning over several turns, 28 and 29 December 2026

Scratch code for one study. It does not follow the project rules and is not for `main`.

1. `plans.ts` takes positions at the start of a turn in Hard games and plays 11 whole plans forward to half time on the same dice. `look.mjs` picks the best plan on half the dice and scores it on the other half. `which.mjs` finds the plans and tries that earn the gain.
2. `over.ts` picks a plan with the planner's playouts, then asks on fresh dice what it adds for one turn, from the next turn on, and for the rest of the half, with the planner and with Hard at 4 samples playing the turn. `over-look.mjs` reads it.

Result, touchdowns to half time per position:

| | Planner plays the turn | Hard plays the turn |
| --- | --- | --- |
| Plan for this turn only | +0.015 ± 0.005 | +0.002 ± 0.005 |
| Plan from the next turn on | +0.001 ± 0.003 | +0.002 ± 0.004 |
| Plan for the rest of the half | +0.016 ± 0.005 | +0.002 ± 0.006 |

827 positions in 114 games on the laptop and eliot, a plan picked in 390. Keeping to a plan over later turns adds nothing. All of the gain is in the turn at hand, and Hard's own search already finds it.
