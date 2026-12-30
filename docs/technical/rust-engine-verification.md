# Rust match engine verification

The [mutation results](rust-domain-mutations.tsv.gz) cover the Rust domain at
`2961bb744`, identical to the domain at `1d21237f3` after rebasing. They
include every candidate, its source location, the enclosing function or data
item and the observation that determined its result. The mutation counts,
Kani results and 1,315-game replay below predate the later Frenzy, High Kick
and crowd changes.

## Mutation testing

The inventory scans 284 Rust files under `crates/domain/src`. Of those, 251
yielded candidates. Cargo-mutants 27.1.0 listed 10,052 changes. The extra 254
swap strict and inclusive comparisons using the same rules as
[the exact-limit check](../../rust/xtask/src/limits.rs).

| Outcome | Candidates |
| --- | ---: |
| Compiler rejected the generated alternative | 4,280 |
| Test failure, replay difference or panic | 4,418 |
| Stack overflow | 3 |
| Memory limit | 6 |
| CPU limit | 3 |
| Survived after reaching a recorded game | 867 |
| Survived with only unit or integration test coverage | 80 |
| Neither recordings nor tests reached the enclosing code | 649 |
| **Total** | **10,306** |

Of 6,026 buildable alternatives, 4,418 changed an observation or panicked.
An additional 12 failed to finish. The remaining 1,596 are test gaps or
changes the observations cannot distinguish. Treating every survivor as
equivalent would overstate what the tests show. The 254 exact-limit cases
break down into 163 detected and 91 surviving.

### How the cases ran

This run used one selectable change at a time in temporary instrumented
copies of the workspace. It used the cargo-mutants inventory and the domain
and boundary test binaries. It did not rebuild the workspace once per change.
The compiler diagnostics in the table are for these instrumented alternatives.
Common reasons include missing trait implementations and unsupported operators.

The baseline ran without a mutation. The first replay pass saved command
boundaries and sampled busy functions across the 43 checked-in recordings.
It made 297,641 probes. A second pass took all 1,065 survivors reached by
recordings through every relevant opening, command and check in those files.
That pass made 2,332,044 probes and detected another 128 changes. It compared
replies and engine state, reran the recording checks when state differed and
continued from the altered position until the states agreed. A state whose
copy could not be established as equal took the longer replay path. The
larger 1,315-game parity corpus is a separate check.

Tests added during the run cover the exact limits on movements, throws,
setup, roll previews and arena passes, plus fixture metadata, activation
state and presentation order. Of 498 initially surviving variants reached
by the expanded test binaries, 312 failed. One also failed the second replay.
The final count credits each variant once. After the pass geometry helper
began accepting the pitch area directly, all 41 of its file’s candidates
were rerun. The same 34 failed tests, six survived and one failed to build.

All 17 interrupted runs were repeated individually with an unchanged control.
Five iterator mutations failed the targeted neighbour test. Nine variants
exhausted stack or memory. Three ran into the 17-second CPU limit. The
corresponding controls completed in at most 3.2 seconds. Memory checks used
a 1.5 GB address-space limit.

### Reading a survivor

A hit records entry into a function or a read of a data item. It does not
establish that a particular branch ran. The table separates missing coverage
from a reached change that produced no observable difference. For instance,
many pass previews are UI queries that a command replay never requests.
A setup score can change without altering which player wins the slot.
Movement and ricochet tests cover specific obstacles, throws and dice.

Some exact limits cannot distinguish legal inputs. An integral displacement
in `axis_window` cannot equal half a square, and a half-integral cell edge
cannot equal zero. In `narrow`, zero fits in an i8, so the overflow fallback
at zero is unused. On the supported pitches the squared separation of two
points on the board is at most 821. Positive equality with 2,500 times a
squared integer in the pass ruler is impossible. These arguments apply only
to those limits.

From the repository root, list the unexercised changes with

```sh
gzip -cd docs/technical/rust-domain-mutations.tsv.gz | awk -F '\t' '$5 == "unreached" {print $2}'
```

The `initial` and `full_replay` columns retain the first detected outcome or
survival count. The last number in each is the number of replay probes.
`added_tests` records the focused rerun. `replay_files` counts recordings
tried in the second pass. `compared_drift` counts divergent states on
recordings where all baseline copies compared equal. The final two columns
are isolated rerun and control times in seconds.

For a new change, run the standard per-file mutation checks from `rust/`.
They build each variant independently and report survivors, including
those documented here.

```sh
cargo xtask mutate crates/domain/src/rules/pass_path.rs
```

## Formal verification

Kani 0.69.0 verified all 2,125 unique automatic checks in the
[per-function results](rust-domain-proofs.tsv.gz). This covers the checks Kani
can generate for domain functions with supported input types. It cannot
establish that every game rule matches the rulebook.

The earlier run ended with 54 loop limits and 23 timeouts. The domain now
checks a pass against the pitch area directly and separates setup decisions
from the text shown to players. The unused generated `Debug` implementation
for the temporary `PassFlight` structure was removed. These changes affected
which functions Kani could check.

The results combine three runs, matched by full Rust function name.

- At loop bound 26, 2,118 of 2,124 checks passed. Six exceeded the bound.
- At bound 100, those same six passed. Five check debug formatting and one
  checks equality of two square sets.
- After `path_enters` switched from a pair of spans to the pitch `Area`,
  Kani could generate a check for it. Both that check and the repeated
  `axis_window` check passed at bound 26. The total counts `axis_window` once.

From `rust/`, run `cargo xtask prove` to check the six longer loops at bound
100 and the remaining functions at 26. Each check has a 240-second timeout.
Both groups must finish with nonempty results and zero failures. Exceeding
a loop bound now fails the command.

## Match and browser checks

### Before integrating the latest rules

The release simulator reproduced all 1,315 recorded games and all 263,041
recorded coach choices after the pass geometry change. The production web
build contained 1,212 modules in 85 chunks. The module list contained no
legacy TypeScript match services, JavaScript coach, Phaser or Cannon.

Fourteen Chromium scenarios passed across two runs. The first run exposed a
Deathbowl layout error. After the fix, the focused rerun loaded the correct
pitch, restored a saved match and completed a round with three computer teams.

### After integrating the latest rules

The 43 checked-in recordings contain 31,894 steps. After bringing in the
Frenzy, High Kick and crowd changes, nine games needed fresh runs from their
original seeds. The other updates used the recorded commands and the new
skill description in opening saves and later reloads. The TypeScript reference
supplied the expected results. The Rust replay matched all 43 games, including
the checked states, events, legal actions and save checksums where present.

The workspace passed 184 Rust tests. The client passed type checking, lint
and 100 focused tests across 17 files. The input probes before and after the
tooling cleanup agreed on 16 sampled boards and 5,439 inputs.

The release WebAssembly build passed seven phone scenarios in Chromium with
mobile layout and touch enabled. They cover portrait and landscape play,
selection, movement, End Turn, passing, setup, kick-off and planning actions
including Jump and Throw Team-mate. These checks do not measure Galaxy S20
frame times, input latency, heat or battery use.

Run the phone checks from the repository root with a built test client.

```sh
pnpm exec playwright test --project=browser-gameplay --workers=1 e2e/browser/phone-layout.e2e.ts e2e/browser/phone-plan.e2e.ts
```
