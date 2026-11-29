# Pass and rush probe

Plays Standard-against-Standard matches over every roster of one game type and watches each team's own declarations. It records three things per team:

- **Pass chances.** A declaration where our carrier may still Pass and a team-mate stands within Long range who can score after the catch, already stands in the end zone, or is at least three squares nearer the end zone. It records why the planner did not pass, whether a pass made the search shortlist, what Hard chose when one did, and a forced-pass comparison.
- **Rush threats.** A player who could reach next-turn scoring range, where the carrier could still hand off or pass to him, only by a route whose sole rolls are Rushes, while no safe route gets there. It records whether he ended the turn in range, and one forced-rush comparison per team turn.
- **Last turns.** At our last turn of each half while we hold the ball: whether the carrier could reach the end zone, whether only a hand-off or a pass could score, whether one was tried, whether it scored, and how far short the carrier ended.

A forced comparison plays the board out from the same save with the same dice seeds, once with Standard's choice and once with the forced line, to the start of our next turn, and scores both with `evaluate`, as Hard does. `--samples` sets the seeds per comparison; 0 turns the comparisons off. `--hard` asks Hard (8 samples, 4 options, no deadline) at every pass chance where a pass made the shortlist; Hard cannot pass otherwise. Deathbowl runs without comparisons.

```sh
pnpm exec tsx scripts/coach/pass-probe/run.ts --game-type sevens --games 320 --seed 41600 --samples 8 --hard --out sim-results/pass-probe/sevens.json
pnpm exec tsx scripts/coach/pass-probe/measures.ts --game-type sevens --games 320 --seed 41600 --out sim-results/pass-probe/measures.json
pnpm exec tsx scripts/coach/pass-probe/report.ts sim-results/pass-probe/sevens.json --measures sim-results/pass-probe/measures.json --summary sim-results/pass-probe/summary.json
```

The simulator grants every Sevens team five Desperate Measures, so most teams hold Set Piece, which makes a pass accurate and caught on a 2+. `measures.ts` replays the start of each match to record who holds it, and `--measures` splits the report by it.

The seed picks the pairing as the [coverage command](../action-coverage/README.md) does, so 320 seeds from a multiple of 32 give every roster 20 matches. The fleet script takes the same shape. Findings are in [Coach passing and rushing](../../../docs/technical/coach-passing-and-rushing.md).
