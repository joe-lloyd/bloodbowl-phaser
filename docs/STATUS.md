# Project status

Last checked: 20 December 2026. This page describes implemented behaviour and
known gaps, rather than a release promise or a claim of complete rules coverage.

## Playable now

Local two-coach matches support team selection, setup, kick-offs, regular and
special player actions, scoring, half-time, results and saved-match resume.
A [computer coach](technical/computer-coach.md) can take Player 2 instead, at
Standard, Hard or Legend difficulty.
Teams can develop across matches and enter leagues or tournaments, against
other coaches or computer teams whose games the computer simulates.
The [roster update audit](ROSTER_UPDATES_2026.md) records the 2026 data updates
and their sources. Team Captain, Bribery and Corruption, Favoured of and
League choice follow the [team special rules](SEVENS_RULES.md#8-team-special-rules)
section of the Sevens checklist.

The public catalog contains 111 skill and trait families, and 108 of them are
registered as in-match rules. Insignificant is enforced during roster
construction instead, unless the competition selects the dated NAF Sevens
rulings. Swarming is a team special rule implemented in setup, and applies
under both rule choices. See the [rules policy](SEVENS_RULES.md).
Decay also stays unregistered: Sevens does not use the Casualty Roll that it modifies.
Breathe Fire (Ice) is a Secret League trait that is named on players but has no
effect yet.
A registered rule and a passing scenario do not prove every interaction is correct.

## Rules and progression gaps

The [Sevens checklist](SEVENS_RULES.md) is the detailed implementation audit.
These are its rules whose status is missing, differs or check.
`pnpm docs:check` fails when this list disagrees with the checklist.

- **MP1** Matched Play's draft budget, lost unspent gold, and Sideline Staff
  and Inducements paid from that budget have not been checked against the
  engine.

[The October rules review](RULES_REVIEW.md) records reproduced fixes and the
remaining audit findings. It is a dated review, not a guarantee about every
current path.

## Online play

Both browsers run the engine and exchange commands through Firestore. Checksums
and resyncs help recover state divergence. Firebase authentication and database
rules restrict access, but there is no authoritative game server validating
all gameplay. Play with coaches you trust.

The [active lockstep tasks](../openspec/changes/online-lockstep-play/tasks.md)
still include a determinism test with real delays, the waiting coach taking
over the clock from a stale driver, and agreeing the per-decision time limits. A page that
comes back to a match replays the commands it missed, so a decision it owed
is still open and can be answered. Treat online play as experimental.

## Developer tools and build limits

- The simulation CLI plays whole matches between automated coaches.
- Sandbox, the kick-off playground and Sound Test are development tools, gated
  on configured deployments. The playground is at `/kickoff-playground`. It
  opens straight into any kick-off event a coach plays, and its URL keeps the
  event, the kicking side, both teams and the number of players.
- The Vite production bundle builds independently of private rulebook files.
  The TypeScript check passes, and CI runs it on every pull request; see
  [build instructions](DEVELOPMENT.md#build-and-preview).

## Evidence to run

| Claim                                         | Check                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Deterministic scenarios                       | `pnpm e2e:engine`                                                                           |
| Actual browser interactions                   | `pnpm e2e:browser`                                                                          |
| Reviewed screenshot baselines                 | `pnpm e2e:visual`                                                                           |
| Whole-match interactions and replay           | `pnpm sim --games 10`                                                                       |
| Documentation links and private-file tracking | `pnpm docs:check`                                                                           |
