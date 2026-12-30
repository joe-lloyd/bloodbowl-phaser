# Testing

Choose checks for the behaviour you change. Vitest covers unit and headless
behaviour. Playwright runs engine scenarios, browser interactions and visual
comparisons. Simulations exercise rules together across full matches.

## Fast local checks

Before running the full suite or the native simulation tests on a fresh
checkout, build the simulator so compilation stays outside the test timeout.
CI does this before starting each unit test shard.

```bash
(cd rust && cargo build --locked --release --target-dir target -p sim)
```

```bash
pnpm exec vitest run path/to/test.ts
pnpm exec vitest run __tests__/unit/skill-catalog.test.ts
pnpm exec vitest run                         # full Vitest suite
pnpm docs:check                              # links and private references
```

Use literal expected outcomes through public entry points. Avoid tests that
only mirror an implementation helper or confirm which internal function ran.

### Mutation testing

Stryker changes the code in small ways and shows which changes no test notices.
Run it on the rules you changed before you call the work done. It is heavy, so
it runs on another machine and never in pull request CI:

```bash
foreman run mutation -- pnpm mutate --mutate src/game/rules/departures.ts
```

`stryker.config.json` lists the files a full run covers: the rules that decide
matches, money and saved careers. A full run takes hours. To check one module
against its own tests, add
`--testFiles "__tests__/unit/rules/departures.test.ts"`, which takes a minute or
two. In such a fast run Stryker now and then reports a survivor that no test ran
against: its `testsCompleted` in `reports/mutation.json` is 0. Ignore those, or
run again.

For each change that survives, add the table row that catches it, or delete the
code it changed. When a change behaves the same as the original, or only changes
the words of an error, say so in the pull request.

### Property tests

When a rule holds for every input, such as "a saved team loads as it was" or
"buying and selling never makes gold", write one property test with
[fast-check](https://fast-check.dev/) instead of a list of examples. They live
beside the other tests as `*.property.test.ts`.
[`playerCareer.ts`](../../__tests__/utils/playerCareer.ts) gives a player a
random but legal career to start from.

`fc.assert` returns a promise, so always write `await fc.assert(…)`. Without the
`await` a failing property can pass; lint fails on it. When a property finds a
failing input, fix the code and add that input to a table test.

### Proofs

Two functions are proven for every possible input, because a missed case would
lose something a coach cannot get back:

- [`newestSave.ts`](../../src/game/persistence/newestSave.ts): of all saved
  matches the newest is the current one. A different match is offered beside it,
  and is left out only when an even newer one takes its place.
- [`teamHold.ts`](../../src/competition/teamHold.ts): a team is never released
  while its league still holds it for the next season, or while it still plays.

The contract is the `//@ ensures` lines at the top of each function.
[LemmaScript](https://github.com/midspiral/LemmaScript) turns them into Dafny,
which checks them. `pnpm prove` runs in CI, and the first run on a machine
downloads Dafny. After you change a proven function, make its proof again and
commit both files it writes:

```bash
foreman run script --memory 3 --bring src/competition/teamHold.dfy \
  --bring src/competition/teamHold.dfy.gen -- pnpm prove regen src/competition/teamHold.ts
```

A proof shows that the code matches the contract, not that the contract is
right. So when you change one, also break the code on purpose, for example by
returning a constant, and check that the proof then fails. The prover sees only
the fields in the function's own types: two saves with the same time looked
identical until `snapshot` was added.

Ask the owner before you prove another function.

## Scenario and browser checks

```bash
pnpm e2e:install       # install the pinned Chromium build once
pnpm e2e:engine        # scenario matrix without a browser
pnpm e2e:browser       # real board interactions and HUD decisions
pnpm e2e:visual        # compare reviewed screenshots
pnpm e2e:case dodge    # filter by case name or id
pnpm e2e:report        # open the previous run's report
```

See [E2E testing](../E2E_TESTING.md) for case definitions, artifacts, emulator
setup and baseline updates. The tests live in `e2e/`. Browser tests use a
production bundle in CI and deterministic fixtures rather than a live cloud account.

For online transport and reload checks, use the opt-in emulator project or the
[two-browser match harness](../../e2e/online-match/README.md).

## Reproduce dice outcomes

Use a fixed seed and reproduce the actual action sequence. A seed depends on
all dice consumed before the result, so an isolated roll is not always a valid
seed for the whole operation.

[`__tests__/utils/seed-finder.ts`](../../__tests__/utils/seed-finder.ts) provides
`findSeedForDiceSequence`, `findSeedForBlockOutcome` and injury-chain helpers.
The shared rule-case tooling also finds and records outcome seeds; see the
[E2E seed workflow](../E2E_TESTING.md). Commit stable reproductions rather than
searching large seed ranges in every test run.

## Whole matches and performance

```bash
pnpm sim --games 10
pnpm perf
```

[Simulations](../SIMULATION.md) record blocking findings and support replay.
The [performance log](perf-log.md) records measured changes.
Compare performance on the same hardware and workload. Keep sprite animation
smooth while testing any reduction in rendering work.

## Type and build checks

```bash
pnpm typecheck
pnpm lint
pnpm build:netlify
```

`pnpm typecheck` runs tsrs, the Rust port of the TypeScript 7 checker, over the
app and over `functions/`. It reports no errors, and CI fails a pull request
that adds one. Vite transpilation does not replace this check. See
[development](../DEVELOPMENT.md).

## Lint, size, complexity and duplication

`pnpm lint` runs three tools, all native binaries:

- **oxlint** runs every lint rule, configured in `.oxlintrc.json`. It gets type
  information from tsrs. Rules oxlint has natively run natively. The rest run
  from the original ESLint plugins (unicorn, sonarjs, eslint-plugin-n) in
  oxlint's JS plugin host, under the names `unicorn-js/`, `n-js/` and
  `sonarjs/`. The comment rule is in `lint/house-rules.mjs`.
- **fallow** finds unused files, exports and dependencies, import cycles
  (`fallow architecture`), copied code and cognitive complexity over 12,
  configured in `.fallowrc.json`. Rules that must fail the build are set to
  `error` there, because fallow only warns on several of them by default.
- **`pnpm lint:directives`** fails on file-wide or same-line `eslint-` and
  `oxlint-` directives, because an oxlint directive could switch the comment
  rule off.

oxlint enforces these limits on every function and file outside the tests:

| Rule | Limit |
| --- | --- |
| `complexity` | 10 paths through a function |
| `max-lines` | 800 lines per file |
| `max-lines-per-function` | 60 lines |
| `max-params`, `max-depth` | 3 |
| `sonarjs/no-identical-functions` | no two functions with the same body |

Tests, `e2e/`, `src/testing/` and `src/data/ruleScenarios/` are exempt from the
size limits and from fallow's complexity check. The copy check skips only
`src/testing/` and `src/data/ruleScenarios/`. Split a
test file that passes 800 lines by `describe` block, and put the setup the parts
share in a helper module beside them.

JS plugins get no type information. A few unicorn rules that skipped `Map` and
`Set` code under typed ESLint, such as `no-for-each`, now flag it; write
`for…of` instead.

Code written before these rules is recorded as a baseline: oxlint's in
`oxlint-suppressions.json`, as a count per file and rule, and fallow's in
`lint/fallow-baselines/`. New problems fail. When you split a long file, simplify a
complex function or remove a cycle, lint fails until you shrink the baseline:

```bash
pnpm exec oxlint --prune-suppressions
pnpm exec fallow dead-code --save-baseline lint/fallow-baselines/dead-code.json
pnpm exec fallow duplication --save-baseline lint/fallow-baselines/dupes.json
pnpm exec fallow health --complexity --save-baseline lint/fallow-baselines/health.json
```

The dead-code baseline also holds the import cycles that `fallow architecture`
reads. Commit the smaller files with the change. Do not add entries by hand.
