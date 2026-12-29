# Surprise plays, 29 December 2026

Tried and not shipped. The code is on `t3/surprise-plays`, this bench on `t3/surprise-bench`, the position study on `t3/plans-over-turns` in `scripts/zz-wild` and `scripts/zz-win`.

| Test | Result |
| --- | --- |
| Pick by the chance to win, 1,145 saved second-half positions | -0.2 ± 2.1 points in a hundred |
| 40 random moves and 10 skipped declarations beside the list, 4,722 positions played on by the planner | +0.30 ± 0.15 touchdowns a team a game against Hard, +0.16 ± 0.13 against the list with the same tries |
| Legend with them against Legend, 432 full matches on the laptop | -6.3 ± 2.9 points in a hundred, 1.66 times the thinking |
| The same, 80 full matches on eliot | -5.6 ± 6.0 |

`check.ts` found no fault in the built coach: by Hard's score its picks beat Legend's, and 97% of its surprise moves reached their square.

The likely reason, not tested: the playouts and the end-of-turn score both assume the planner plays on. The surprise plays beat the planner's replies, and Legend replies better.
