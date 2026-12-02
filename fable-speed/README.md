# Speed research evidence, 2 December 2026

Prototypes and measurements behind `/Users/joe/.t3/training-ground-plan/fable-speed-report.md`. This branch is local evidence. It is not meant to merge, and the code does not pass the house lint rules.

All timings come from old-mac, an i9-9880H, one core, niced. The base tree was the Opus review's six-item prototype, which matches `origin/main` at 4c136a85b except for five coach files. Both patches apply to `origin/main`.

## Patches

- `patches/memo-prototype.patch` adds the playout memo to `src/simulation/ai/search.ts` and two memory accessors to `planner.ts`. `BB_MEMO=0` turns it off.
- `patches/search-instrumentation.patch` logs every search to `globalThis.__SLOG`: per-sample scores, duplicate-state counts, own-turn and reply time.

Apply one at a time with `git apply fable-speed/patches/<name>.patch`.

## Scripts

Run from the repository root with `node --import tsx fable-speed/scripts/<name>.mts`. The worktree needs `node_modules`.

- `mid-memo.mts <seed> <rosterA> <rosterB> <from> <count> [gameType]` plays the planner on both sides for `from` coach calls, then Hard on seat 0 for `count` commands. It prints the step hash, the final hash, coach milliseconds and CPU milliseconds. Needs the memo patch.
- `hard-mid.mts <seed> <rosterA> <rosterB> <from> <count> <out.json>` does the same with the instrumentation patch and writes the search log.
- `sync-dice.mts <pairs> <seedBase> <out.json>` plays mirrored planner pairs with plain dice and with dice keyed by turn, team and roll name.

## Analysis

Python 3, `numpy` for most of them.

- `var_structure.py` reads every lab report in the evidence folder and prints the design effect and the mirrored-pair correlation.
- `luck.py` fits the crude luck proxy on the TG6 labs and re-scores other labs with it.
- `seq.py` simulates early-stopping rules for a Hard lab.
- `slog_summary.py`, `slog_an2.py` and `gate.py` read the search logs in `logs/`.
- `kernel/k.c` and `kernel/k.mjs` are the same flat route relaxation in C and in typed-array JavaScript.

## Measured results

Playout memo, bundled with esbuild, default Node flags. Step and final hashes match with the memo on and off in every row.

| Stretch | Coach ms off | Coach ms on | Saving |
| --- | --- | --- | --- |
| Seed 7, Human v Orc, commands 0 to 90 | 23,229 | 16,041 | 31% |
| Seed 23, Dwarf v Skaven, from call 120 | 29,393 | 19,603 | 33% |
| Seed 11, Skaven v Dwarf, from call 300 | 23,596 | 16,432 | 30% |
| Seed 5, Orc v Human, from call 560 | 10,499 | 5,867 | 44% |
| Seed 31, Goblin v Human, Gutter Bowl, from call 200 | 32,390 | 25,455 | 21% |
| Total | 119,107 | 83,398 | 30% |

Runtime, seed 5 stretch, memo off, same hashes in every row:

| Run | Coach ms | CPU ms |
| --- | --- | --- |
| tsx | 11,592 | 17,524 |
| esbuild bundle, node | 10,723 | 16,151 |
| bundle, `--max-semi-space-size=64` | 9,500 | 14,713 |
| bundle, `--single-threaded-gc` | 9,553 | 13,396 |
| bundle, both flags | 9,680 | 13,514 |
| bundle, Bun 1.4.4 | 14,412 | 22,706 |
| bundle, memo on | 6,290 | 11,159 |
| bundle, memo on, both flags | 6,720 | 10,514 |

The first version of the memo changed play on the Gutter Bowl stretch. A cache hit skipped the planner call that stores the activation it chose, so later steps of that activation planned without it. The patch here restores the stored plan on a hit.
