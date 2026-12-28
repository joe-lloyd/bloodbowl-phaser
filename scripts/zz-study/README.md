# Teaching Hard what a turn is really worth, 27 December 2026

Scratch code for one study. It does not follow the project rules and is not for `main`.

1. `recorder/record.mjs` and `replay.py` record Hard's searches with ten plays on 120 samples and replay search rules on them. Ten plays on 8 samples beat four on 24 by Hard's own score, with a quarter fewer playouts.
2. 528 real games found no clear gain from that alone: +0.45 ± 2.45 points in a hundred. Hard's end-of-turn score was the weak part.
3. `zz-truth.ts` plays Hard at 4 samples. At one declaration in eight it plays each of the planner's ten best plays 16 times, saves the board where our turn ends, and plays on with the planner to half time. `zz-run.mjs` spreads games over workers, and `go.sh` and `chain.sh` send blocks to a machine and bring the rows back.
4. `study.py` asks how much a pick really gains. `rich.py` adds candidate facts about the board (`feats.py`). `select.py` and `sets.py` choose a small set. `net.py` trains a network on the same rows; it was no better.
5. `fit_final.py` fits the weights in the form the game uses: least squares on differences inside a position, ridge 1000 on standardised features, five folds by game. It writes `refit.json` for `scripts/coach/value-net/apply_refit.py` and prints `HAND_OVER_RESTART`.
6. `zz-real.ts` plays real games with a score read from a JSON file. `ship.sh` runs the official Hard lab on a remote machine against a frozen copy of `main` in `scripts/zz-base`.

Rows per game type and block are in `~/tmp/truth/data` on old-mac: `Y.f32` holds the lead at half time, the final lead, Hard's score, who receives, the lead when our turn ended and the features. `K.i32` holds seed, game type, position, play, sample, how the turn ended, half and lead. `X.u8` is the encoded board.
