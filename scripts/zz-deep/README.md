# Looking a full round ahead, 29 December 2026

Scratch code for one study. It does not follow the project rules and is not for `main`.

The study of plans over several turns let the planner play the later turns, so it could not show what a stronger coach makes of a position. These tests close that gap.

| Test | Result, points in a hundred |
| --- | --- |
| Open scorer bonus against Hard, 960 matches (`threat,hard`) | -1.2 ± 1.4 |
| Hard that plays on through the reply and our next turn and averages both scores, 224 matches (`blend,hard`) | +5.7 ± 4.6 |
| The same on fresh seeds, 348 matches | +6.0 ± 3.2 |
| Both runs pooled | +5.9 ± 2.6, 8.6 times the thinking |
| The same with half the samples against Legend, 352 matches (`blend4,legend`) | +0.5 ± 2.8, 2.7 times the thinking |
| The full version against Legend, 256 matches (`blend,legend`) | +3.0 ± 3.0, 4.5 times the thinking |
| The same on fresh seeds, 256 matches | -0.8 ± 3.4 |
| Both runs against Legend pooled | +1.1 ± 2.3, 4.4 times the thinking |
| Quick score for ten plays, then a round ahead with the best six, against Legend, 432 matches (`stage8,legend`) | -3.7 ± 2.4, 1.9 times the thinking |

- `deep.ts` plays each option on to half time from the same board, once with the planner and once with Hard. `look.mjs` and `picks.mjs` read it: both order the plays much the same way (168 positions).
- `threat.py` prices an open scorer on the rows of 27 December: +0.028 [+0.010, +0.046] touchdowns.
- `match.ts --pair a,b` plays full matches between two shapes. `sum.mjs` pools runs, also from the `.parts` folder of a run that was cut off.
- The wait in headless Chromium on jellybingus, mean a computer turn after the board went still: 2 cores 10.6 s against 3.6 s, 8 cores 5.4 and 5.1 s against 3.4 s. On 8 cores no search hit the 4 second limit.

Not shipped. The rule set before the last run was a pooled gain over Legend clearly above zero. The game code on this branch is not for `main`: Legend's budget here is the experiment's. Legend against Hard in this bench (`legend,hard`, 640 matches, 30 December): +3.7 ± 2.3 at 2 times the thinking. With the 480 matches of 28 December (+0.4 ± 2.7) that makes about +2.3 ± 1.8.
