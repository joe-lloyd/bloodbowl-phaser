# Skill-aware policy comparison

This compares a frozen modular planner candidate with archived pre-change decision code. The published confirmation predates feeding-valuation review corrections in the final PR; see [the results and provenance limits](RESULTS.md#review-corrections-after-acquisition). It does not tune weights during acquisition or treat skill trigger counts as win value. The archived planner uses the same current engine, legal candidates and team snapshots as the candidate.

The first modules cover Secure the Ball, Hypnotic Gaze, Multiple Block and native Thrall feeding support. `createPlannerCoach({ skillPlans: false })` disables the modules for diagnosis; the experiment imports the actual old planner instead of relying on that switch as its control.

## Run on Daily Driver

Freeze a full source export containing `src`, `scripts/coach`, `package.json`, `pnpm-lock.yaml` and `tsconfig.json`. Give the frozen baseline its full original `src` tree and dependencies as well. Do not modify acquisition sources while a run is in progress.

```sh
pnpm exec tsx scripts/coach/policy-study/run.ts \
  --baseline frozen --baseline-revision c55748321ee15d16a4060181c0818e35640f66ac \
  --revision YOUR_CANDIDATE_REVISION --smoke --workers 8 \
  --out sim-results/smoke

pnpm exec tsx scripts/coach/policy-study/run.ts \
  --baseline frozen --baseline-revision c55748321ee15d16a4060181c0818e35640f66ac \
  --revision YOUR_CANDIDATE_REVISION --seed-base 14000000 --workers 8 \
  --out sim-results/confirmation
```

The schedule includes all 410 snapshots: 82 native public recipes, 164 focused advanced builds and 164 cost-matched randomized builds across 30 rosters. All 72 learnable skills are assigned in the advanced inventory; traits remain native. Each development/replicate group uses cyclic opponent offsets 11 and 37.

Each seed block has four games. The candidate uses team A on both physical sides, then team B on both sides, against the archived opponent. The full run has 3,280 matches and 820 blocks. The smoke run takes 24 whole blocks involving Vampire or Multiple Block builds on a separate 12-million seed range. Confirmation defaults to 13 million; `--seed-base` permits a disjoint range after a correction. This is a balanced sample, not a round-robin of every possible pair.

The worker saves initial teams and command traces, immediately replays each game, and compares its final state hash and all authoritative event counters. Results use atomic writes. Resume requires identical source digests, baseline digests and jobs; changing report or dashboard files is allowed. A failed worker fails the pool. Each worker's heap is capped at 512 MB with `--max-old-space-size=512`, about five times the largest live heap a Hard search reached; pass your own `--max-old-space-size` to node to change it. Engine findings remain in results and block promotion.

## Publish evidence

Place `candidate-source.tar.gz` and `frozen-source.tar.gz` in the run directory to include the exact exports. An optional `smoke-summary.json` retains smoke evidence.

```sh
PYTHONDONTWRITEBYTECODE=1 python3 scripts/coach/policy-study/report.py \
  --run sim-results/confirmation --out sim-results/policy-report \
  --skill-plan sim-results/advanced-study/dashboard/skill-plan.csv
```

The report requires every scheduled result. It validates identities, schedule balance, replay markers and event reconciliation. If a result has findings or did not finish, its entire four-game block is excluded from performance estimates. Both the point estimate and 95% interval use exactly those included blocks. The interval resamples whole block means 2,000 times; individual games are not independent samples. Every excluded block and every finding remains auditable in `games.csv` and the manifest.

The offline HTML includes development cohorts, total TD/CAS/turnovers, per-roster results for both policies and deltas, natural action selection, all 108 skill/trait event totals, and optional per-skill guidance from the earlier study. That guidance remains a tactical hypothesis, not an optimal-use claim. Roster deltas and the equal-roster mean are descriptive, without individual confidence intervals. Retained bash objectives are 2 TD / 3 CAS SPP, versus 3 TD / 2 CAS normally.

The ZIP contains CSVs, provenance, manifest, optional source archives and the HTML. Detailed skill and roll contexts use command-entry position; they do not establish endpoint feeding support. Selected declarations are distinct from completed gaze or multiple-block commands. Unfed Bloodlust and bite events are counts, not comparable success-rate denominators. Full traces and game JSON stay beside the acquisition and are not bundled in the spreadsheet ZIP.

Limitations: one frozen scripted opponent, fixed skill inventories, no induced league growth and no Hard/Legend exploitability comparison yet. A confidence interval spanning 50% is inconclusive. More activations or fewer turnovers alone do not establish a higher win rate. The first modules model bounded tactical opportunities rather than an exhaustive multi-turn search.

## Score a lab by the ship rule

`score.py` scores one or more report folders, one per game type, and pools them:

```sh
python3 -B scripts/coach/policy-study/score.py sim-results/sevens/report sim-results/street/report
```

It prints the pooled change in points share net of dice luck, a line per game type, the same two lines plain, a line per team-feature bucket, the roster lines as a diagnostic and a verdict. Every line but the plain ones is net of luck, and the verdict reads them. Each interval resamples whole blocks 2,000 times with seed 7. The pooled and game-type lines give half the candidate-minus-frozen gap, which is the change in points share. Bucket and roster lines give the whole gap between the candidate's games with those teams and the frozen coach's games with them, as `ci.py` did.

The buckets come from each team's players at kick-off, never from its roster name. `report.py` writes the features into `team-games.csv`. For a report made before that, `score.py` reads them from the report's `manifest.json`. The thresholds split the 1,344 teams of the lab inventory, 336 in each of the four game types, into buckets of about equal size:

| Feature                        | Buckets                                 | Teams in each     |
| ------------------------------ | --------------------------------------- | ----------------- |
| Mean MA                        | under 5.5, 5.5 to 6.1, 6.1 or more      | 464, 432, 448     |
| Mean ST                        | under 3, 3 to 3.25, 3.25 or more        | 288, 560, 496     |
| Mean AV                        | under 8.4, 8.4 to 8.9, 8.9 or more      | 448, 480, 416     |
| Share of players with Dodge    | none, under 30%, 30% or more            | 552, 388, 404     |
| Big guys, ST 5 or more         | none, one or more                       | 720, 624          |
| A passer, PA 3+ or better, or Pass | none, one or more                   | 688, 656          |
| Share of players with Stunty   | none, any                               | 848, 496          |
| A depleted start               | no, yes                                 | every eighth pair |

Mean ST sits at exactly 3 for a third of the teams, so its middle bucket is the largest. A depleted game reads its features from the team that started, without its absent ball carriers; see the [policy lab](../policy-lab/README.md). A bucket is scored only with at least 60 candidate team-matches, and a scored bucket whose interval lies wholly below zero is flagged. The verdict is `fails` when the pooled change is below zero, a game type lies wholly below zero, or a flagged bucket's replication is wholly below zero too. It is `replicate` while a flag has no replication, and `passes` otherwise. For each pending flag it prints the `--rosters` list for a study on fresh seeds in each game type. Pass the replication's reports back with `--replication BUCKET=REPORT`, once per game type. `--json` prints the same result for the training ground.

## Score net of dice luck

The ship rule reads the net-of-luck line (owner, 10 Dec 2026). Since 24 December 2026 every game records [what each roll was worth](../roll-worth/README.md), and `score.py` takes that `luck:Worth` column off. A report without the column is judged with the older weights per roll type in `luck-weights.json`, described below; `--luck FILE` names other weights. It prints the plain pooled and game-type lines under the judged ones. A report saved before games recorded their luck has no luck columns, so `score.py` refuses it; `--plain` judges it on the plain line.

Every roll's chance of success is known before it lands, so successes minus chance average zero whatever either coach does. A weighted sum of those terms can come off each game's result without biasing the change, whatever the weights. Mirrored pairs already cancel luck until the coaches first differ, and this removes part of the noise after that.

- The lab's telemetry keeps a ledger per game: for each team and roll type, the rolls, the summed chance and the successes. A skill check's chance comes from its own target and modifier, so a 2+ Set Piece pass is expected to succeed. Armour counts the dice reaching the AV, an injury its 8+ and 10+ chances, and block dice each face. `report.py` writes `luck:<roll type>`, successes minus chance, into `team-games.csv`.
- A run played before the ledger replays its traces in the tree that played them, `luck-ledger.ts <run> <out> --shard 0/4`, then `report.py --run <run> --out <report> --luck <out>`. The report checks each replayed hash.
- `luck.py <old reports>` fits one weight per roll type by least squares, each game's points against the two teams' luck difference, and writes `luck-weights.json` with the labs it came from.
- The `luck-weights.json` here was fitted on the TG6 attempt and the TG7b retry, 37,632 replayed planner games, and explains 21% of a game's result. On other labs it narrowed the interval as much as 1.15 to 1.36 times the games would, and Set Piece and the re-roll pricing kept their published gains inside the new intervals.
- A lab whose own games trained the weights is refused, by the results digest in its `provenance.json`, because its luck was fitted to its own results.

`luck-ledger.ts --position 36` is an experiment in the style of poker's AIVAT, kept behind its flag. It replays each dice command with every outcome of its first roll forced, up to 36, and books the position score of what happened minus their average. On the TG7e Hard lab, the one lab it covered in full, it was no better than the exact ledger: 1.22 times the games against 1.26. It costs about 15 times as long to replay.

## Stop a lab early

A lab stops once the sign of its full run is clear (owner, 10 Dec 2026). It plays its pairs in look order and looks every 5 pairs of each game type, from 20 pairs in all. It stops once the chance that the full run ends at or above zero is over 95% or under 5%, reading the full run as normal around the current change with spread `se * sqrt(1 - t)`, where `t` is the share of pairs played. The verdict then reads only the pairs played.

Look order sorts the pairs by a salted SHA-256 of their ids. The bare hash is the one `schedule.ts` uses to pick the depleted pairs, which put every depleted pair at the front of a look.

`score.py --stop` applies the rule. On a finished lab it replays the looks and judges the pairs played up to its stop, as the live lab would have. `--pairs N` gives the full run's pairs per game type while a lab is still playing. The last line then says `stops`, `play on` or `no stop`. `keep.py` writes each look's keep file for `shard.mjs`, from the job list that `shard.mjs` reads. Every stage that judges a verdict plays this way. A pilot is the looks to 10 pairs, and its full run carries on from there in the same run folders. A lab of one game type has no look before 20 pairs, so its loop starts at 20:

```sh
for pairs in 5 10 15 20 25 30 35 39; do
  python3 -B scripts/coach/policy-study/keep.py all-ids.txt $pairs > keep-$pairs.txt
  # each game type: node shard.mjs all-ids.txt keep-$pairs.txt runs/<type> -- tsx scripts/coach/policy-study/run.ts ...
  # each game type: merge.py --subset look-$pairs/merged/<type> runs/<type>, then report.py into look-$pairs/reports/<type>
  python3 -B scripts/coach/policy-study/score.py look-$pairs/reports/* --stop --pairs 39 > look-$pairs/score.txt
  grep -q '^stopping rule: play on' look-$pairs/score.txt || break
done
```

Replayed on the full Hard runs of 9 and 10 December, the rule stopped B2 after 25 of 39 pairs, the Street Bowl round 3 and round 7 labs after 20 and 35, and the 1,200-game standing run after 20 of 150. None of their verdicts changed. B1b passed on the plain line and fails net of luck, with Beach Bowl wholly below zero.

## Stop one study early

`run.ts --stop-sure 0.99` applies the same idea inside one run, which the training loop uses for its confirmations. It plays the pairs in look order and looks after 40 of them and then every 20, net of dice luck. It stops when the chance that the full schedule ends at or above zero falls under 1%, or rises over 99% with at least half the pairs played. Pairs count in look order, so the stop never depends on which game finished first. The run then drops the games of later pairs, and its manifest lists the pairs it kept and `stoppedEarly` with the games planned. The driver takes it through `BB7_STUDY_FLAGS`.

## Checks

```sh
pnpm exec vitest run __tests__/simulation/skill-plans.test.ts \
  __tests__/headless/frenzy-second-block.test.ts
pnpm exec tsrs --noEmit -p scripts/coach/policy-study/tsconfig.json
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover \
  -s scripts/coach/policy-study -p 'test_*.py'
```

## Follow-up modules

1. Throw Team-mate, Right Stuff, Lethal Flight, Strong Arm and Bullseye: scoring and damaging throws, legal targets, landing risk and possession cost.
2. Fouls and weapons: ejection/bribe costs, armour and injury, allies in danger and ordinary block alternatives.
3. Punt, jump and reactive choices: beneficial, irrelevant and harmful boards for each context.
4. Opponent modules, including Vampire support denial, and fresh Hard/Legend/exploiter confirmation.

Every module must supply accepted declarations and continuations, useful and harmful tactical evidence, and a held-out comparison. Passive skills need outcome measurement instead of forced selection. The earlier 108-row skill plan is the detailed inventory for these milestones.
