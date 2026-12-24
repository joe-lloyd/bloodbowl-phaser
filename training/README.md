# Training ground

A companion app for the computer coach. It shows what each planner weight
makes the coach do, what every team can do, and keeps candidate weight sets
to try. It never ships with the game: the live site builds from the root
`index.html` and `vite.config.ts`, and nothing there imports this folder.

| Part         | What it holds                                                              |
| ------------ | -------------------------------------------------------------------------- |
| `app/`       | The page: Weights, Teams, Candidates, Runs, Training, Coverage and X-ray   |
| `server/`    | A Node server for the built page, a JSON API and an MCP endpoint           |
| `catalogue/` | The plain-English descriptions and the views built from the game's modules |
| `boundary/`  | The schemas every request and response passes through                      |

The server reads the weights, rosters and skills from the game's own modules,
so the app cannot disagree with the coach. It does no heavy work.

## Run it

```sh
pnpm training:build
TRAINING_GROUND_DATA=~/training-ground pnpm training:serve
```

Then open <http://127.0.0.1:3960>. The server reads three variables:

| Variable                     | Default                                  | Use                                                                                                |
| ---------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `TRAINING_GROUND_DATA`       | none                                     | The folder for candidate files. It must be outside the repository.                                 |
| `TRAINING_GROUND_PORT`       | `3960`                                   | The port.                                                                                          |
| `TRAINING_GROUND_HOST`       | `127.0.0.1`                              | The address. Use `0.0.0.0` to serve the home network.                                              |
| `TRAINING_GROUND_NAMES`      | `localhost,127.0.0.1,training.home.arpa` | Host names the server answers. A request for any other name is refused, which stops DNS rebinding. |
| `TRAINING_GROUND_FLEET`      | `~/.t3/deathbowl-plan/fleet/fleet.sh`    | The fleet script that coverage runs and Deathbowl benches use.                                     |
| `TRAINING_GROUND_FLEET_SKIP` | `hasaki jellybingus`                     | Fleet hosts to leave out. hasaki queues behind other agents' jobs.                                 |

To work on the page, run the server and `pnpm exec vite -c training/vite.config.ts`.
Vite serves the page on port 3300 and passes `/api` and `/mcp` to the server.

## Tools for agents

`boundary/schemas.ts` defines each tool once, and the app serves it three ways:

- `POST /api/tools/<name>` with the input as JSON. `GET /api/tools` lists
  the tools with their input schemas.
- MCP over Streamable HTTP at `/mcp`, without sessions.
- WebMCP: the page registers the same tools through `document.modelContext`
  when the browser has it.

The tools are `list_weights`, `list_teams`, `get_team`, `list_candidates`,
`get_candidate`, `save_candidate`, `delete_candidate`, `start_run`,
`list_runs`, `get_run`, `cancel_run`, `judge_candidate`, `start_training`,
`stop_training`, `get_training`, `get_pull_request_text`, `get_coverage`,
`get_xray`, `price_xray` and `split_xray`.

There is no sign-in, so serve it only on the home network. The server refuses
any request whose `Origin` header names another site, so a web page elsewhere
cannot save or delete candidates.

## Candidates

A candidate is `<id>.json` in the format `parseWeightFile` reads, so the
policy study takes it as it is:

```sh
pnpm exec tsx scripts/coach/policy-study/run.ts --weights ~/training-ground/<id>.json
```

The file always lists its `rosters` and `gameTypes` layers, because a file
without `rosters` keeps the shipped roster tweaks. For the same reason, a
save that leaves out `rosters` or `gameTypes` keeps the current layer. A second file,
`<id>.about.json`, holds the name, the note and when it was saved. Saving
refuses any value outside the weight's tuning bounds.

## Adding a weight

`WEIGHT_INFO` in `catalogue/weightInfo.ts` has an entry for every key of
`DEFAULT_WEIGHTS`, so a new weight without a description fails the type
check. `FEATURE_INFO` does the same for the board-evaluation features and
`SKILL_USE` for every skill.

## Runs

The server does no heavy work. `start_run` starts a shell job that keeps
running if the server stops, and records it in `runs/<id>/` in the data
folder: the request, a copy of the candidate, the job's log and, when it
ends, its exit status. A run's state and progress come from those files, so
they survive a restart. Its result is read once from the files the job brings
back and kept in `result.json`.

| Run        | Where        | What it plays                                                                                                         |
| ---------- | ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `pilot`    | Daily Driver | `daily-driver.sh pilot` with the candidate's weights: 192 paired games on fixed seeds, in any game type but Deathbowl |
| `full`     | Daily Driver | `daily-driver.sh full`, the whole Sevens lab, on fresh seeds                                                          |
| `study`    | Daily Driver | `daily-driver.sh study`: fresh seeds in one game type, kept to the games of the teams named                           |
| `coverage` | the fleet    | `action-coverage/run.ts` from seed 2,000,000, the seeds main's coverage runs use                                      |
| `bench`    | the fleet    | `four-seat-bench.ts`, Deathbowl between two coaches. It plays the shipped weights, not a candidate.                   |

Every lab run plays this checkout's `HEAD` against itself, with the
candidate's weights on one side, so the change it measures is the candidate.
`full` and `study` take seeds no earlier run used. The lab cannot play
Deathbowl; its coverage comes from a coverage run.

A lab run's scorecard comes from `scripts/coach/policy-study/score.py`, the
scorer the orchestrator and agents use too, run on the stage's
`team-games.csv`. The server needs `python3` for it. The scorecard holds the
pooled change in points share against the current weights, a row per
team-feature bucket and, under "Rosters", a row per roster. Every interval
resamples whole eight-game blocks 2,000 times. Roster rows are a diagnostic
and never block a change. A run whose stage fails the lab's acquisition
gate, for engine findings or excluded blocks, ends as failed with the gate's
line in its log.

`judge_candidate` takes the newest finished lab run of the candidate's
current weights in each of Sevens, Street, Gutter and Beach Bowl, preferring
fresh-seed runs to pilots, and scores them together with `score.py`, net
of dice luck. The scorecard and the verdict show the plain pooled change
beside the judged one. The ship rule:

1. Pooled over the game types, the change is not below zero.
2. No game type's interval lies wholly below zero.
3. No team-feature bucket stays wholly below zero. A bucket groups the teams
   by one feature read at kick-off from their players' stats and skills,
   such as mean MA or the share with Dodge. A bucket with at least 60
   candidate team-matches whose interval lies wholly below zero is flagged.
   A flagged bucket gets one replication: a study per game type of the
   bucket's rosters on fresh seeds, started with `replicates` naming the
   bucket. The Replicate button under the verdict starts them. The flag
   blocks only if the replication is wholly below zero too.

The verdict is `replicate` while a flag waits for its replication, and
`incomplete` until every game type has a run. Replication runs never count
as a game type's main run. A replication is scored only once the newest of
its studies in every game type has finished; until then the bucket shows
"Replication running" and the verdict neither passes nor fails. A report
saved before the feature columns is scored on its pooled, game-type and
roster rows, and its buckets show "Features not recorded".

The training loop applies the same rule to each round's confirmation in
its game type, and replicates a flagged bucket with a study of its rosters.

`cancel_run` stops the local job and the processes it started on Daily
Driver and the fleet hosts.

## Coverage

`get_coverage` reads `merged.json` in each of the fleet's run folders and the
coverage runs started here, and shows the newest that has the game type. Each
source names the coach that played it, the planner or Hard at a sample count,
and its teams, starting rosters or the lab's developed teams. Runs started
here play the planner on starting rosters.
Per roster it counts the actions and reactions offered and chosen, and the
skills held and used. Each source says whether a skill counts as held for
players set up on the pitch or, before 10 Dec 2026, for the whole squad. Each skill carries the same badge as the Teams screen. A skill whose
effect the engine never announces shows no uses even when it worked.

## Training loop

The loop tunes `GAME_TYPE_WEIGHTS`, one game type a round, and keeps only
steps that pass the ship rule. It never changes the game's code or `main`:
each step it keeps is saved as a candidate, and a person or an agent opens
the pull request.

```sh
curl -s -X POST localhost:3960/api/tools/start_training -d '{"gameType":"all","rounds":4}'
curl -s -X POST localhost:3960/api/tools/stop_training
```

`start_training` takes `gameType` (one game type, or `all` in turn),
`rounds` (leave it out to run until stopped), `games` (the fleet games each
round plays to choose its step, 2,400 by default) and `from` (a saved candidate to start
from instead of the current weights).

Agents ask the owner before every start or restart, and always set `rounds`.
[AGENTS.md](../AGENTS.md#coach-training) has the rule.

A round has three steps, each a job like a run's:

1. **Choose a step.** Every weight with room to move, 58 of them, is pushed
   up or down by 0.2 at once, at random: on the odds scale for the four
   chances (`safeMove` and the like) and on the log scale for the rest, so
   0.2 is about 22%. `pairs.ts` plays the plus version against the minus
   version on the fleet, on the lab's teams, from fresh seeds. Each pair of
   teams plays four games, so both versions coach both teams from both sides
   and games the two play alike cancel. Every game counts net of dice luck,
   by [what each roll was worth](../scripts/coach/roll-worth/README.md).

   The step then comes from the last 40 rounds of the game type together,
   from every loop, as `landscape.ts` works it out. Each round says how much
   better one set of weights is than another, and so does each confirmation,
   passed or not. The model reads them as one hill: a slope for every weight,
   and a fall of 0.0025 points share for each squared unit away. It takes the
   step it expects the most from, up to 0.2 for each weight, and confirms it
   when it should gain 0.25 points or more. Otherwise the round ends there,
   and the next one measures another direction.

   Until 24 December 2026 a round used only its own measurement and moved
   every weight by the same amount, 0.2 when the difference spanned two
   standard errors. The 125 December rounds show that moving every weight by
   0.2 costs 0.53 ± 0.03 points whichever way it goes, about as much as a
   typical direction gains. So those steps went too far, and their 56
   confirmations gained 0.1 points on average.
2. **Confirm it.** A fresh `study` of that game type plays the step against
   the weights the round started from on Daily Driver, so a step that gives
   back an earlier round's gain fails. Until 24 December 2026 it played the
   shipped weights instead. The step passes when the pooled
   change is not below zero and no team-feature bucket stays wholly below
   zero. A flagged bucket gets one study of its rosters on fresh seeds, and
   its flag stands only if the bucket is wholly below zero there too.

   The confirmation plans 504 of the lab's 672 blocks of eight games, and
   stops once its answer is clear. It looks after 40 blocks and then every
   20, and stops when the chance that all 504 would end at or above zero is
   under 1% or over 99%. A step that looks good still plays at least half its
   blocks, so the buckets and the coverage guard have enough games to judge.
   Replayed on 56 studies of the December loops, the stop gave the same
   answer as the whole study on 55 of them. Simulated on steps as good and as
   bad as December's, a study plays about 3,000 games on average and is as
   accurate as the whole 5,376 were before each roll had its own worth: a
   fifth of the kept steps are truly worse either way. The gain a kept step
   reports runs a little high, because a lucky run stops sooner. The
   replication of a flagged bucket always plays in full.

   The loop's studies also replay one game in 20 instead of every game to
   prove that a saved match plays back the same. The game results do not
   depend on it.
3. **Guard coverage.** Each study writes `variety.json`: per roster and
   block, how many team-matches under each policy declared each action and
   triggered each skill. The guard counts the distinct actions and the
   distinct skills a roster is expected to show in 100 team-matches, for
   every roster and for the average one. That is 66 checks at once, so a
   check fails the step only when chance alone would drop any of the 66 as
   far less than 2.5% of the time. Chance comes from swapping the two
   policies' labels in whole blocks at random, 2,000 times.

   Until 23 December 2026 each check stood alone, on its own 95% interval.
   Over the 56 studies of the December loops those intervals fell wholly
   below zero 124 times and wholly above it 128 times, which is chance. They
   threw out 27 of the 35 steps that had passed the ship rule. This rule
   throws out 2 of them.

A step that passes is saved as the candidate `Loop <start> round <n>`,
with every change the loop has kept so far, and the next round starts from
it. A step that fails is dropped and the next round tries new directions.

The Training screen starts and stops the loop and shows each round: the
step it measured, the weights it moved, the confirmation scorecard, any
replications and the coverage guard. Each kept candidate has a button that
writes its pull request text, which `get_pull_request_text` also returns:
the weight changes, the evidence from every round that kept them and the
commands that reproduce each confirmation. A round's gain is over the weights
that round started from, so the rounds of one game type add up.

Why these sizes: the 24 November study found that half a step on the log
scale in any one weight moves the points share by under a point. Pushing all
58 at once adds their effects along one direction, and 0.2 keeps a step
inside the range the rounds measured. 2,400 games measure a step to about
0.012 of points share. Until 23 December 2026 plus and minus each played the
current weights, and that took 16,000 games: their difference was half as
large and carried the noise of two sets of games. Playing each other took
3,200, and pricing each roll by its moment took a quarter off that.

The loop keeps its state in `training/<loop>/` in the data folder: the
request, then per round its perturbation, its jobs, the proposed step and
the outcome. The server looks every 20 seconds. After a restart it keeps
waiting on the job that is running; a round whose job died is deleted and
played again. It runs one job at a time, and before it starts one it waits
while a run from the Runs screen or another lab job is using Daily Driver.
Two failed rounds in a row stop it. Seeds come from ranges no run uses:
fleet games from 1,800,000,000 and studies from 2,000,500,000, 4,000,000
apart.

## X-ray

The X-ray screen shows how the planner prices one every-option board, the
named positions in `__tests__/simulation/every-option/boards.ts`:

- the pitch, with the selected player's role worth on every square, the role
  that wins each square and the squares he can reach;
- the options best first, each price split by weight;
- for a clicked option, the pick against it weight by weight;
- a slider for each weight that matters on the board, with a strip that shows
  which option wins along the weight's tuning range;
- Hard's end-of-turn score for each option it shortlists, split by feature.

A price splits by weight by raising one weight 10% and scaling the change
back up. Most terms are linear in their weight, so the parts add up to the
price. What a single weight cannot account for shows as "Not linear in one
weight".

Everything at the shipped weights comes from one file, because the strips
and Hard's playouts take minutes on the large boards. Write it on hasaki and
copy it to the data folder:

```sh
heavy sim pnpm xray:precompute --commit "$(git rev-parse --short HEAD)"
cp sim-results/xray.json "$TRAINING_GROUND_DATA/xray.json"
```

It takes about 5 minutes on 4 workers. The screen names the commit it was
written at. Boards that stop at a reaction or a dice choice rather than a
declaration are left out.

A moved slider prices the board again on the server, about 0.4 to 0.7 s on
old-mac for seven players a side, then splits the new prices over the
weights that matter on that board, about 6 s. Hard never runs live.

