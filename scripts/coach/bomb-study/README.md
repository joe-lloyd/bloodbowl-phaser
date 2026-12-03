# Bomb aim study

This study measures where a Throw Bomb lands and who it knocks down, so the planner can choose an aim square. It ran on 3 Dec 2026. This branch holds the study scripts and is not meant to merge. The planner work should move `model.ts` into `src/simulation/ai/` and bring it up to the lint rules there.

- `model.ts` computes the exact outcome of a bomb aimed at one square, using the engine's own range, marking and interception helpers. It covers the accuracy roll, interception, the three-step scatter with the pitch-edge stop, catches with rethrows up to the engine's cap, and the blast.
- `boards.ts` sets out the study boards: open-field landing, a lone standing enemy, a lone prone enemy, two enemies with a gap, a line of scrimmage, a cage and an enemy in the throwing lane.
- `sample.ts` throws real bombs through `HeadlessGame` for every aim on every board and writes the engine tallies next to the model's figures.

Run it on hasaki, never on old-mac:

```sh
heavy sim bash -c 'for i in 0 1 2 3; do pnpm exec tsx scripts/coach/bomb-study/sample.ts --shard $i/4 --out sim-results/bomb-study & done; wait'
```

The full run is 562,000 bombs and takes about four minutes on four workers. `--board <name>` runs one board and `--trials <n>` overrides the trial count.

The analysis, the results and the report are in `~/.t3/training-ground-plan/evidence/bomb-study/`. The report is published in htmlify as Blood Bowl, `bomb-aim-study-2026-12-03/`.
