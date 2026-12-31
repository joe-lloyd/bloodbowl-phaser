# Rules review, 25 October 2026

Six reviewers each took one area of the rules (set-up and kick-off,
movement, blocking and injury, passing, match flow and progression, skills
and rosters) and compared the engine with the 2025 rulebook. Every claim
below was reproduced by running the engine, unless marked otherwise. Disputed
rules were checked against the text of the 2025 rulebook (third season).
That book has no Sevens chapter, so Sevens-only numbers are listed as
unverified rather than wrong.

The short answer: the core dice maths is right. Block dice, assists, the
injury and casualty bands, the range ruler, Dodge and Rush targets, the kick-off
table and the turn count all check out. The bugs sit where rules meet: a pass
caught by an opponent, a turnover in the middle of a move, a skill that should
apply to a foul as well as a block. Several whole systems are wired but have no
effect yet: weather, purchased inducements, and injuries carried between league
matches.

## Fixed

Each fix has a test that fails on the old engine.

| Area | Fix |
| --- | --- |
| Passing | A Pass or Hand-off that the passing team does not end up holding is a turnover. Before, an opponent could catch your pass and you kept the turn. A drop that bounces to a team-mate who catches it is no longer a turnover. |
| Movement | A move may not pass through a Prone or Stunned player's square. Crossing one is a Jump, with its Agility test. The pathfinder no longer routes through them either. |
| Movement | Movement allowance counts across every `move` command in an activation. Before, splitting a move reset it, so an MA 6 player could cover 10 squares. |
| Movement | A Pick-up is an Agility test at -1 per marking player, with no +1. Every pick-up was about one pip too easy. |
| Movement | Tackle and Prehensile Tail only work from the square the dodger leaves. |
| Movement | A step that needs both a Rush and a Dodge rolls the Rush first. Before, a Shadowing marker could end up in the same square as the mover. |
| Blocking | A Blitz includes exactly one Block. A Both Down where the attacker had Block left the Blitz open for more blocks. A plain Block had the same hole. |
| Blocking | Loner is rolled when a team re-roll is spent on block dice. Before, big guys re-rolled blocks for free. |
| Injury | Fouls and crowd pushes go through the same injury and armour rules as blocks: Thick Skull, Stunty, Iron Hard Skin. |
| Match flow | Team re-rolls are tracked per half and refill at half-time. Before, they came off the roster for good, and a league team lost them permanently. |
| Match flow | A touchdown in the opponent's turn ends that turn, and the scorers skip their next turn, as the rulebook says. Before, a team could get a seventh turn. |
| Kick-off | Team 2 kicking onto its own line of scrimmage is a touchback. The check was off by one column. |

The simulation harness learned the rules it was missing, so it now finds each
of these: passes to any square, Jumps, one Block per Blitz, a turnover check
after every pass, and the movement allowance.

### Second pass

Each of these also has a test that fails on the old engine, and every
change follows the 2025 rulebook text.

| Area | Fix |
| --- | --- |
| Weather | Very Sunny, Pouring Rain, Blizzard and Sweltering Heat now change rolls, from one weather table in `src/game/rules/weather.ts`. A Blizzard refuses Long Passes and Long Bombs. |
| Kick-off | A kick-off that bounces back over the line or off the pitch is a touchback. |
| Passing | Hail Mary Pass is a choice, and a pass beyond the Range Ruler is refused without it. An inaccurate pass that leaves the pitch is thrown in from the last square it was on. No Ball players may not intercept, and Extra Arms gives +1. Distracted players cannot catch. |
| Throw Team-mate | It has its own once-per-turn limit, and Kick Team-mate does not use it. The landing roll counts marking and a Subpar Throw. A failed landing is a turnover only with the ball. Swoop belongs to the thrown player. Bullseye re-rolls one Scatter, and a Superb Throw scatters 2 instead of 3 (November 2026 errata). |
| Bombardier | No move before the throw, and one bomb per turn. |
| Movement | A Jump onto the ball needs a Pick-up. Jumps can be re-rolled, and Prehensile Tail, Diving Tackle and Tentacles affect them. Leap and Pogo can cross an empty square. |
| Movement | Every action with a Move shares one movement phase: walk, Rush, Dodge, Jump, Stand Up and carry. It covers Move, Blitz, Pass, Hand-off, Foul, Secure the Ball, Throw and Kick Team-mate, Punt and Hypnotic Gaze. The engine refuses movement in any other declared action. Stand Up is part of Move, not an action. Standing to Block with Jump Up is the one exception. |
| Movement | A Rooted or Chomped player is offered no Move, Jump or squares. |
| Secure the Ball | A plain 2+ roll, with no Sure Hands re-roll. |
| Match flow | Stunned players turn over to Prone at the start of their own team's turn and count as activated for it (owner's ruling, 31 December 2026). |
| Blocking | Frenzy's second block follows a Stand Firm. It costs no movement on a Blitz, so it never needs a Rush (owner's ruling, 30 December 2026). Stand Firm and Sidestep work during a chain push. Pile Driver is optional and works on a Blitz. |
| Armour | Mighty Blow and Claws apply only to Block knockdowns. Stab, Chainsaw and Projectile Vomit respect Iron Hard Skin and the other armour skills. Chainsaw's +3 against its owner applies only after a knockdown or fall. |
| Skills | A failed Bloodlust bites an adjacent Thrall, or causes a turnover and Distracted. Hypnotic Gaze can be re-rolled. The Leader re-roll survives a KO and is saved and synced. |
| Skills | My Ball players may never declare a Pass or Hand-off. |
| Roster data | The Troll Slayer's Hatred (Troll) and the Underworld Skaven's Animosity (Goblin) now fire. The generated Snotling test team is legal. |

Simulated matches now field a legal line-up for every roster, with up to
four positionals, instead of mostly Linemen. That is how the Rooted and My
Ball bugs surfaced.

### Third pass, 14 November 2026

| Area | Fix |
| --- | --- |
| Stalling | A ball carrier who could score without rolling any dice and ends the activation without scoring is Stalling (p.80). The crowd rolls a D6 at the end of the activation and Knocks them Down for a Turnover on a result equal to or higher than the team's Turn number. Forgoing the activation still rolls, and putting the ball down with Fumblerooski still counts (May 2026 FAQ). A league team with no Stalling player earns +1 to its Winnings (p.95). |
| Ball & Chain | Each square is its own command with its own facing, up to MA and then two Rushes. A failed Rush enters the square first and then Falls Over. A Standing player in the square gets a normal Block Action: the coach sees the dice and the re-roll window, Stand Firm can refuse the push, a boxed-in target is chain-pushed, and Foul Appearance is ignored. Against a team-mate the coach always picks the die, and a team-mate Knocked Down is a Turnover. |
| Ball & Chain | Knocked Down, Falling Over or Placed Prone, the Fanatic takes an Injury Roll with no Armour Roll, Stunned counting as Knocked-out. Off the pitch counts as Pushed into the Crowd, where Stunned is Reserves (FAQ). Stand Firm leaves the Fanatic where it started, the square still counted (FAQ). Chomped never stops the lurch (FAQ). A sabotaged weapon going off is a KO with no Injury Roll (FAQ). |
| Blocking | A Knocked Down player's Armour Roll, and any Injury, come before the ball they dropped Bounces (p.44). A Skull or a Both Down on a carrier bounced the ball first. |
| Simulation | The computer coach's Ball & Chain command passed a square where the protocol takes a facing, so every simulated lurch went East. |

### Fourth pass, 6 December 2026

| Area | Fix |
| --- | --- |
| Throw Team-mate | The Action may be declared with no team-mate beside the thrower, as long as a Right Stuff team-mate is in reach. The thrower moves first, then picks up the team-mate next to their new square (p.80). |
| Throw Team-mate | A Prone or Stunned team-mate may be thrown. A player thrown while Prone, Stunned or Distracted fails the landing with no roll (p.82). A crash landing still knocks the occupant down. |
| Throw Team-mate | A thrown player whose Scatter or Swoop flight leaves the pitch is hurt by the crowd, and that is a Turnover. A held ball is thrown in from the last square on the pitch (p.81). Before, the flight stopped at the edge of the pitch. On a walled sideline the flight hits the wall instead. |

### Fifth pass, 23 December 2026

| Area | Fix |
| --- | --- |
| Blocking | A forced follow-up (Frenzy, Taunt, a forced follow-up after a push into the crowd) comes before any other dice, as an optional one does (p.63). A ball that Bounces back into the square the target left is then a Catch by the blocker, and a failed Catch is not a Turnover (p.35, p.62). Before, the ball Bounced first and the blocker was moved onto it, which rolled a pick-up and ended the turn on a failure. |
| Falls | A player who Falls Over makes the Armour Roll, and any Injury and Casualty, before the ball they held Bounces, the same as a player who is Knocked Down (Falls Over). That covers a failed Dodge, Rush or Jump, a barricade, and a Rush that fails on the way into a Blitz. Before, the ball Bounced first. |
| Blocking | A POW! applies the Push Back in full before the Knock Down, so a loose ball the target is pushed onto Bounces before their Armour Roll (Block Dice, Pushed Players). Before, the Armour Roll came first. |
| Crowd | Injury by the Crowd is settled, with Regeneration and the Apothecary, before a held ball is thrown in or Bounces from a Trapdoor (p.68). Before, the ball came back first. |

## Still open

### Sevens rules from Spike! 22

[SEVENS_RULES.md](SEVENS_RULES.md) lists every Sevens rule and its status.
Inducements, league injuries, staff prices, Argue the Call, Dedicated Fans,
Journeymen and firing now follow it. Still open there:

- Razzle-Dazzle and Magic Scroll are rolled and held but do nothing. A
  second Action needs its own declaration rules, and the engine has no
  Sports-Wizard.
- Seed teams and old saves still carry characteristic losses from before
  the Sevens injury tables, and loading still applies them.
- The penalty-free set-up concession still wipes the conceding team's SPP.
- In an online match the opponent cannot name their Primary skill choice,
  because only the owner sees Manage Team. Hot-seat play works.
- Simulated teams get Prayers and Desperate Measures for free but buy no
  other inducements, so only the tests cover those.

### Wrong in rarer situations

- A Jump may land on any square next to the jumped player that is not next
  to the jumper, which is five squares on a diagonal; the engine offers three.
- The action menu still offers Throw Bomb after the once-per-turn limit is
  spent; the engine refuses the declaration.
- Dump-off skips interception and the pass skills.
- The browser has no Hail Mary toggle or Swoop direction choice yet: it
  throws a Hail Mary only beyond the Range Ruler, and Swoop scatters normally.
- `pnpm e2e:seeds --refresh --config X` wipes every other committed seed.

### Not implemented

- Tournament prizes. League winnings, spending, Journeymen, Expensive
  Mistakes and computer teams spending their own Treasury follow
  `openspec/specs/league-winnings/spec.md` and
  `openspec/specs/league-treasury/spec.md`.
- Seasons and the re-draft screen. Since added: club seasons in
  `src/competition/seasonEnd.ts` and `offSeason.ts`, and league seasons,
  play-offs and redrafts in `src/competition/leagueSeasons.ts` and
  `leaguePlayOffs.ts`.
- Conceding during play. Only the set-up concession exists.
- Deflections, and their SPP.

## Claims the rulebook overturned

- "A pass of 1 or less after modifiers should be Wildly Inaccurate, not a
  fumble." The 2025 rules have no Wildly Inaccurate result. A pass that is a
  1 after modifiers was a fumble, so the engine was right. The November 2026
  errata later moved the line: a pass fumbles below 1 after modifiers, or on
  a natural 1. See [the November errata](ROSTER_UPDATES_2026.md#november-2026-errata-9-december-2026).
- "Following up onto the ball skipped the +1 pick-up modifier." This was
  claimed in [pull request #41](https://github.com/joe-lloyd/bloodbowl-sevens/pull/41). There is no +1, so that old path was right. A
  follow-up no longer rolls a pick-up at all: see the fifth pass above.

## Sevens numbers that could not be checked

These match no 11-a-side rule, and no Sevens text was available to confirm
them:

- D3+1 players for Solid Defence, Quick Snap and Charge!.
- One player per Wide Zone.
- The six-column neutral zone.
- The Time-Out turn bands.
- An Apothecary casualty re-roll of 4+.
- Pitch Invasion hitting one player.
- Extra Team Training at 150,000.
- The 7 to 11 player and four-non-Lineman roster limits.
- Doubled re-roll prices at draft.

## The official Sevens rules: Spike! Journal Issue 22

The magazine has now been read. [SEVENS_RULES.md](SEVENS_RULES.md) lists
every Sevens rule with an ID and compares each one with the engine. It
settles the numbers above. The pitch, set-up limits, D3+1 kick-off
selections, turn count and roster limits match. Argue the Call, the
injury tables, Time-Out, Solid Defence, throw-ins, kick-off deviation,
staff prices, inducements and the advancement details differ. The progression
switch stays: Advanced League with SPP remains a choice alongside the
official Sevens advancement.
