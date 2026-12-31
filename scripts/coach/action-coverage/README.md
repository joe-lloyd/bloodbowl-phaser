# Action and skill coverage

Plays matches over every official roster of one game type, the same coach on both sides, and counts, per roster, how often each action and skill came up and how often the coach used it.

```sh
pnpm exec tsx scripts/coach/action-coverage/run.ts --game-type sevens --games 640 --seed 992 --out sim-results/coverage/sevens.json
pnpm exec tsx scripts/coach/action-coverage/merge.ts sim-results/coverage/merged.json sim-results/coverage/*.json
pnpm exec tsx scripts/coach/action-coverage/report.ts sim-results/coverage/merged.json sim-results/coverage/report.html
```

`--game-type` takes `sevens`, `street-bowl`, `beach-bowl`, `gutter-bowl` or `deathbowl`. The worker builds the Rust simulator with Cargo and uses it for Planner and Hard games in all five formats. Deathbowl starts with a four-team roll-off and counts each team's decisions separately. Set `BB_SIM_ENGINE=typescript` to run a reference comparison.

Every side plays the planner unless `--hard-samples N` is given; then every side plays Hard as the policy lab plays it, at N samples a round with no deadline and with the game's hand-over cut. `--teams starting` (the default) plays each roster's starting lineup. `--teams developed` plays the policy lab's developed teams from `labInventory` in `scripts/coach/policy-lab/teams.ts`, so skills that only come from learning count as held. Each roster takes one of its developed teams by seed, so 128 seeds from a multiple of 32 give every roster at least three of them. Deathbowl plays starting rosters only. The coverage file records the coach and the teams per game type, and merge refuses to join game types played differently.
 `--workers` sets the processes on one machine, 4 by default. A run writes one file per match under `<out>.parts/` and folds them into `<out>` at the end, so a stopped run resumes where it left off. The run records its settings beside the parts and refuses to resume over parts made with other settings; delete `<out>.parts/` or choose another `--out`.

The seed picks the rosters, so shards of one seed range add up to the same matches as one long run. For two teams, seed `s` puts roster `s mod 31` at home against a different roster that changes each time the home roster comes round again; every ordered pair plays once in any 930 consecutive seeds, so every roster plays 60 matches. Deathbowl seats four of the same 31 rosters with `deathbowlTableFor`: seed `s` seats roster `s mod 31` and the rosters a fixed stride after it, and the stride changes each time the first roster comes round again, so each roster meets different rivals across seeds. Every roster takes 4 seats in any 31 consecutive seeds that start at a multiple of 31. The game's own `rostersFor` in `src/simulation/commands/fourSeat.ts` is unchanged; it seats only 8 fixed tables, which is why coverage no longer uses it.

The fleet script takes the same shape. Merge refuses a seed that appears in two shards.

```sh
/Users/joe/.t3/deathbowl-plan/fleet/fleet.sh run coverage-sevens 640 992 -- scripts/coach/action-coverage/run.ts --game-type sevens
```

## What it counts

The counts come from `src/simulation/telemetry.ts`, which every runner uses.

- An action is offered once per decision point at which the coach could declare it, and chosen when the coach declared it. Block replacements count by name, such as `declare:blitz:stab`.
- Kicks count apart from throws: a kick launch is `throw-teammate:kick`, a declaration by a player who can only kick is `declare:throwTeamMate:kick`, and two-team coverage plays the official rosters only, so Witch Elf is out.
- A reaction counts by skill, such as `reaction:Pile Driver`: offered each time the engine asks the coach whether to use it, and chosen when the coach says yes. The report lists it as "use Pile Driver" with the actions.
- A skill is held in each match where a player with it was set up on the pitch for at least one drive, so a holder who stayed on the bench does not count. Coverage made before 10 Dec 2026 counted the whole squad; the file records which, the report and the training app say so, and merge refuses to join the two. It is triggered each time the engine announces its effect with `SkillTriggered`. A skill whose effect the engine never announces shows zero triggers even when it changed a roll.
- Re-rolls count by source and skill, such as `skill:Sure Feet` or `team`.
- Rushes and Dodges count every roll, re-rolls included, and the failed ones. Passes count throws; completions count caught passes and hand-offs count caught hand-offs.

The report lists, per game type, the actions offered but never chosen and the skills held but never triggered, then those used under 5 times per 100 matches, then one row per roster.
