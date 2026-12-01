# Coach passing and rushing

This is the research for the training-ground work on rushing (TG6) and passing (TG7). It measures what the computer coach does with the ball in every game type, compares it with a stronger coach on the same boards, finds the causes in the code and proposes the changes in order. It changes no game or coach code. The numbers come from `main` at `468723b6e`, which prices Set Piece, measured on 1 December 2026 with the [pass and rush probe](../../scripts/coach/pass-probe/README.md); engine fixes merged later that day, such as [#428](https://github.com/joe-lloyd/bloodbowl-phaser/pull/428)'s Gutter Bowl hazards, are not in them. The full per-team tables for every game type are in [the data appendix](coach-passing-and-rushing-data.md). Code references point at `e36ebec45`, where the first run was measured on 29 November; later changes, Set Piece among them, have moved some of those lines.

## Findings

- **A stronger coach still declines the passes Standard declines.** At every pass chance the planner turned down, the probe played the position out twice on the same dice: once as the planner chose, once with the pass forced. In Sevens, for teams without Set Piece, the forced pass lost 0.41 touchdowns on average and came out clearly better in 12 of 691 tries, 2%. That is the observed rate; the test alone cannot say how many of those passes were really better. Hard, offered a pass in its shortlist, took it 12 times in 143, where Standard took it 9 times. Street, Gutter and Beach Bowl agree. This finding has not changed since 29 November.
- **Set Piece is priced now, and the gap it showed has mostly closed.** Set Piece is a Desperate Measure: the pass is accurate on a 2+ and caught on a 2+, whatever the PA and AG. The simulation runner gives every Sevens team five free Desperate Measures, so 61% of teams hold it. Since [#426](https://github.com/joe-lloyd/bloodbowl-phaser/pull/426) the planner prices a pass with the card. A team holding it passes in 40% of its Sevens games and completes 31 passes per 100 games; without it, 4% and 3. At the chances Standard still declines, a forced pass came out clearly better in 32 of 829 tries, 4%, against 9% on 29 November, and a Long pass in 6 of 72, against 29%. Hard took the shortlisted pass 126 times in 425 shortlisted chances, where Standard took it 117 times.
- **The owner's bars now split on Set Piece.** Elven Union passes in 28% of its Sevens games, under the owner's half, and the stronger coach found a clearly better pass in 1 of its 20 games with comparisons. Nurgle passes in 27% of its games, far over the under-1% bar: 42% of the games in which it held the card and 4% of the rest. Every passing tier passes in 26% of games, because Set Piece ignores PA and AG.
- **Rushing a receiver into scoring range, the move the 0.92 floor refuses, still loses a little.** A forced Rush into a square from which the player could take a hand-off or pass and score next turn lost 0.02 to 0.04 touchdowns on average in Sevens, Street, Gutter and Beach Bowl, clearly better 3% to 8% of the time and clearly worse 10% to 20%. Deathbowl has no comparisons. The floor is right for the plans the coach has now, because nothing next turn uses the threat the Rush creates.
- **Ending a half one square short almost never happens.** The carrier ended one square short in 1 of 1,993 Sevens last turns with the ball. One transfer short is more common: in 178 of those turns only a hand-off or pass could score. The coach tried it in 85% of them, against 77% on 29 November, and scored in 44%.
- **The coverage figures in the brief count different things.** Dark Elf's 17 throws are Dump-Off throws by its Runner, accepted by the heuristic and almost never caught; the planner declared one pass. Elven Union's 481 chances are declarations at which the carrier could still Pass, repeated through each turn. With a receiver in range who could score, or who stood three or more squares nearer the end zone, Elven Union had 2.7 such turns a game.

So the gap is not a pass decision the planner gets wrong. Set Piece was the one pass it priced wrongly, and pricing it moved Standard from 3% to 26% of Sevens games with a pass while the stronger coach still agrees with its choices. What is left is the boards: receivers who are not open, deep and ready when the ball arrives, and a turn order that lets the carrier move before the receivers. The design below builds those boards first and judges every step on fresh seeds.

## How it was measured

`scripts/coach/pass-probe/run.ts` plays Standard against Standard, the level players meet, with its game plans and close-call variety. It uses the same pairings as the coverage command, so 320 seeds give every roster 20 matches. A probe wraps each side's coach. At each declaration it records:

- **A pass chance**: our carrier may still Pass, and a team-mate within Long range can score after the catch, already stands in the end zone, or stands three or more squares nearer the end zone. It records why the planner made no pass plan for that receiver, or how far below the planner's best the pass was priced.
- **A forced pass**, at most twice a team turn: the first chance and the last before the carrier acts or the turn ends. From the same save it plays the planner's choice and the pass to the best-placed receiver, each on 8 dice seeds, to the start of our next turn. Both are scored by `evaluate`, the position score Hard and Legend use. A pass is clearly better when its mean gain is above zero by more than twice its standard error. With 8 samples about 4% of tries pass that test by chance.
- **Hard's choice** at every pass chance where a pass made the planner's shortlist. Hard ran with 8 samples, 4 options and no deadline.
- **A rush-only threat**: a player who could reach next-turn scoring range, where the carrier could still hand off or pass to him, only by a route whose sole rolls are Rushes, while no route at or above `safeMove` gets there. Once a team turn, when the planner ended the turn or moved that player elsewhere, the probe forced the Rush and compared it the same way.
- **The last turn of each half** in which we hold the ball: whether the carrier could reach the end zone, whether only a hand-off or a pass could score, whether one was tried and whether it scored.

| Run                      | Game types                            | Matches                      | Comparisons                      |
| ------------------------ | ------------------------------------- | ---------------------------- | -------------------------------- |
| Observation              | Sevens, Street, Gutter and Beach Bowl | 640 each, seeds from 102400  | none                             |
| Observation              | Deathbowl                             | 128, seeds from 102400       | none; the lab cannot play it     |
| Forced passes and rushes | Sevens, Street, Gutter and Beach Bowl | 320 each, seeds from 112000  | 8 seeds each, Hard on shortlists |

`scripts/coach/pass-probe/measures.ts` replays the start of each match to record which teams held Set Piece. Only the Sevens simulation grants Desperate Measures. The policy lab grants them only with `--desperate-measures`, and real games have them only when a team buys them with petty cash.

The first run, on 29 November, had five faults in the probe, fixed before this one. Each forced line drew the planner's tie-breaks from one fixed stream, while the planner's own line drew them from its sample's stream. The planner draws from that stream when it hands a decision it does not price to the heuristic, so the two lines of a sample could part on the same dice; on 32 Sevens seeds the fix changed 11 of 116 forced Rushes and 1 of 160 forced passes. The last-turn hand-off option skipped an end-zone catcher who had already acted. A forced Rush was stored beside the carrier and route of the turn's first observation, not the one it played. The last turns of both halves could merge into one turn. The appendix's Oracle games column divided by every observed game, not the games that ran comparisons. The numbers also moved because `main` moved: [#426](https://github.com/joe-lloyd/bloodbowl-phaser/pull/426) prices Set Piece, so Standard now passes with it.

## Passing in Sevens, per team

Short pass is the chance that the team's best thrower completes an unmarked Short pass to its best catcher, with Pass and Catch re-rolls and no team re-roll. A chance turn is a team turn with at least one pass chance. The Standard columns come from all 1,920 Sevens team-matches; the Hard and oracle columns from the 640 with comparisons. Hard passes counts Hard's passes over the chances where a pass made its shortlist. Oracle games is the share of games with comparisons that had at least one turn where a forced pass was clearly better at three standard errors.

| Roster | Thrower | Catcher | Short pass | Chance turns a game | Standard: games with a pass | Completions per 100 games | Hard passes, shortlisted chances | Clearly better pass, turns | Oracle games |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Elven Union | Union Thrower PA2+ Hail Mary Pass/Pass | Union Catcher MA8 AG2+ Catch/Diving Catch/Nerves of Steel | 86% | 2.7 | 28% | 18 | 2 of 35 | 2 of 47 | 5% |
| Imperial Nobility | Imperial Thrower PA2+ Pass | Noble Blitzer MA7 AG3+ Catch | 79% | 2.1 | 42% | 35 | 6 of 18 | 1 of 38 | 5% |
| High Elf | Phoenix Warrior PA2+ Pass/Safe Pass | Dragon Prince MA8 AG2+ My Ball | 74% | 1.4 | 25% | 22 | 5 of 28 | 1 of 31 | 5% |
| Skaven | Skaven Thrower PA2+ Pass/Sure Hands | Gutter Runner MA9 AG2+ | 74% | 2.6 | 20% | 13 | 4 of 24 | 0 of 43 | 0% |
| Underworld Denizens | Skaven Thrower PA2+ Pass/Sure Hands | Gutter Runner MA9 AG2+ | 74% | 2.4 | 27% | 20 | 2 of 15 | 2 of 45 | 0% |
| Vampire | Vampire Thrower PA2+ Pass | Vampire Runner MA8 AG2+ | 74% | 2.1 | 17% | 10 | 4 of 17 | 1 of 32 | 5% |
| Bretonian | Bretonian Knight Thrower PA3+ Nerves of Steel/Pass | Bretonian Knight Catcher MA7 AG3+ Catch/Nerves of Steel | 67% | 2.6 | 27% | 20 | 9 of 37 | 2 of 52 | 5% |
| Human | Human Thrower PA3+ Pass/Sure Hands | Human Catcher MA8 AG3+ Catch | 67% | 2.2 | 22% | 18 | 4 of 15 | 2 of 42 | 5% |
| Witch Elf | Death Hag PA2+ | Witch Elf MA7 AG2+ | 56% | 2.4 | 22% | 18 | 3 of 22 | 2 of 34 | 10% |
| Amazon | Python Warrior PA3+ Pass/Safe Pass | Piranha Warrior MA7 AG3+ | 50% | 2.9 | 25% | 22 | 7 of 30 | 3 of 56 | 10% |
| Chaos Renegade | Renegade Human Thrower PA3+ Pass/Sure Hands | Renegade Lineman MA6 AG3+ | 50% | 1.9 | 27% | 18 | 2 of 13 | 4 of 35 | 0% |
| Norse | Valkyrie PA3+ Catch/Pass | Norse Berserker MA6 AG3+ | 50% | 2.3 | 28% | 18 | 10 of 20 | 1 of 42 | 0% |
| Orc | Orc Thrower PA3+ Pass/Sure Hands | Orc Blitzer MA6 AG3+ | 50% | 1.7 | 40% | 25 | 10 of 18 | 1 of 35 | 5% |
| Wood Elf | Wardancer PA3+ | Wood Elf Catcher MA8 AG2+ Catch | 49% | 2.8 | 15% | 13 | 4 of 42 | 2 of 49 | 0% |
| Halfling | Halfling Hefty PA3+ | Halfling Catcher MA5 AG3+ Catch | 44% | 1.2 | 15% | 12 | 2 of 12 | 3 of 30 | 0% |
| Dark Elf | Dark Elf Blitzer PA3+ | Witch Elf MA7 AG2+ | 42% | 2.5 | 22% | 22 | 5 of 29 | 1 of 48 | 5% |
| Gnome | Gnome Illusionist PA3+ | Woodland Fox MA7 AG2+ My Ball | 42% | 0.4 | 10% | 8 | 1 of 2 | 1 of 7 | 0% |
| Tomb Kings | Anointed Thrower PA3+ Pass/Sure Hands | Anointed Blitzer MA6 AG4+ | 38% | 1.8 | 38% | 32 | 4 of 11 | 1 of 36 | 5% |
| Chaos Chosen | Beastmen PA3+ | Beastmen MA6 AG3+ | 33% | 1.8 | 25% | 18 | 3 of 10 | 1 of 22 | 0% |
| Lizardmen | Chameleon Skink PA3+ | Skink Lineman MA8 AG3+ | 33% | 2.7 | 42% | 37 | 9 of 28 | 1 of 47 | 0% |
| Necromantic Horror | Werewolf PA3+ | Ghoul Runner MA7 AG3+ | 33% | 1.3 | 28% | 20 | 2 of 9 | 0 of 18 | 0% |
| Shambiling Undead | Ghoul Runner PA3+ | Wight Blitzer MA6 AG3+ | 33% | 1.4 | 25% | 18 | 2 of 10 | 0 of 31 | 0% |
| Black Orc | Goblin Bruiser PA4+ | Goblin Bruiser MA6 AG3+ | 22% | 1.6 | 27% | 22 | 3 of 13 | 1 of 30 | 5% |
| Chaos Dwarf | Hobgoblin Lineman PA4+ | Hobgoblin Lineman MA6 AG3+ | 22% | 2.2 | 33% | 25 | 4 of 16 | 1 of 44 | 0% |
| Goblin | Pogoer PA4+ | Doom Diver MA6 AG3+ | 22% | 1.8 | 22% | 20 | 3 of 16 | 0 of 34 | 0% |
| Khorne | Khorngor PA4+ | Bloodborn Marauder MA6 AG3+ | 22% | 1.9 | 27% | 20 | 9 of 15 | 0 of 25 | 0% |
| Night Goblin | Squig Hopper PA4+ | Night Goblin Lineman MA6 AG3+ | 22% | 1.4 | 20% | 17 | 3 of 15 | 2 of 24 | 10% |
| Ogre | Ogre Runt Punter PA4+ | Gnoblar Lineman MA5 AG3+ | 22% | 1.7 | 37% | 27 | 4 of 14 | 1 of 29 | 5% |
| Old World Alliance | Dwarf Blitzer PA4+ | Human Blitzer MA7 AG3+ | 22% | 2.0 | 28% | 25 | 5 of 16 | 2 of 34 | 5% |
| Snotling | Fungus Flinga PA4+ | Fun-hoppa MA6 AG3+ | 22% | 1.2 | 22% | 17 | 5 of 10 | 3 of 19 | 10% |
| Dwarf | Dwarf Runner PA4+ Sure Hands | Dwarf Lineman MA4 AG4+ | 17% | 1.0 | 20% | 18 | 2 of 5 | 1 of 17 | 5% |
| Nurgle | Pestigor PA4+ | Rotter Lineman MA5 AG4+ | 17% | 1.2 | 27% | 20 | 0 of 3 | 1 of 31 | 0% |
| All |  |  |  | 1.9 | 26% | 20 | 138 of 568 | 44 of 1107 | 3% (2 to 5) |

Split by Set Piece, which now decides how often Standard passes:

| Best Short pass | Set Piece | Team-matches with comparisons | Forced passes | Clearly better | Mean gain | Hard passes, shortlisted chances | Oracle games | Standard: games with a pass |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 70% or better | none | 55 | 160 | 2% | -0.43 | 4 of 45 | 5% (2 to 15) | 15% |
| 70% or better | held | 65 | 155 | 2% | -0.33 | 19 of 92 | 2% (0 to 8) | 35% |
| 45% to 69% | none | 62 | 219 | 2% | -0.44 | 2 of 44 | 2% (0 to 9) | 1% |
| 45% to 69% | held | 98 | 276 | 5% | -0.26 | 47 of 153 | 6% (3 to 13) | 41% |
| under 45% | none | 134 | 312 | 1% | -0.37 | 6 of 54 | 1% (0 to 5) | 2% |
| under 45% | held | 226 | 398 | 4% | -0.28 | 60 of 180 | 4% (2 to 7) | 41% |

## Passing in each game type

| Game type | Team-matches, observed and with comparisons | Chance turns a game | Standard: games with a pass | Completions per 100 games | Hand-offs per 100 games | Forced passes | Clearly better | Mean gain | Hard passes, shortlisted chances | Oracle games |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sevens | 1,920 and 640 | 1.9 | 26% | 20 | 56 | 1,520 | 3% | -0.34 | 138 of 568 | 3% (2 to 5) |
| Street Bowl | 1,920 and 640 | 2.3 | 2% | 1 | 30 | 1,927 | 2% | -0.21 | 12 of 161 | 2% (1 to 4) |
| Gutter Bowl | 1,920 and 640 | 1.7 | 3% | 2 | 20 | 1,413 | 2% | -0.20 | 19 of 183 | 3% (2 to 4) |
| Beach Bowl | 1,920 and 640 | 1.9 | 2% | 1 | 51 | 1,698 | 1% | -0.38 | 17 of 216 | 1% (1 to 2) |
| Deathbowl | 512 and 0 | 0.6 | 1% | 0 | 7 | - | - | - | - | - |

Standard's share of games with a pass, then the games with a clearly better forced pass out of the games with comparisons, per team and game type. Each team has 20 games with comparisons in each type, so read the pooled rows above for the rates.

| Roster | Sevens | Street Bowl | Gutter Bowl | Beach Bowl | Deathbowl |
| --- | ---: | ---: | ---: | ---: | ---: |
| Elven Union | 28%; 1 of 20 | 3%; 2 of 20 | 2%; 0 of 20 | 7%; 0 of 20 | 0%; - |
| Imperial Nobility | 42%; 1 of 20 | 2%; 0 of 20 | 8%; 0 of 20 | 3%; 0 of 20 | 0%; - |
| High Elf | 25%; 1 of 20 | 2%; 1 of 20 | 8%; 1 of 20 | 8%; 1 of 20 | 6%; - |
| Skaven | 20%; 0 of 20 | 7%; 0 of 20 | 5%; 0 of 20 | 2%; 0 of 20 | 0%; - |
| Underworld Denizens | 27%; 0 of 20 | 5%; 0 of 20 | 2%; 0 of 20 | 0%; 0 of 20 | 0%; - |
| Vampire | 17%; 1 of 20 | 7%; 0 of 20 | 10%; 1 of 20 | 8%; 0 of 20 | 0%; - |
| Bretonian | 27%; 1 of 20 | 2%; 1 of 20 | 2%; 0 of 20 | 2%; 0 of 20 | 0%; - |
| Human | 22%; 1 of 20 | 2%; 0 of 20 | 5%; 0 of 20 | 2%; 1 of 20 | 0%; - |
| Witch Elf | 22%; 2 of 20 | 5%; 0 of 20 | 3%; 0 of 20 | 7%; 1 of 20 | 0%; - |
| Amazon | 25%; 2 of 20 | 5%; 0 of 20 | 7%; 0 of 20 | 7%; 0 of 20 | 0%; - |
| Chaos Renegade | 27%; 0 of 20 | 2%; 0 of 20 | 3%; 2 of 20 | 0%; 0 of 20 | 0%; - |
| Norse | 28%; 0 of 20 | 0%; 0 of 20 | 0%; 2 of 20 | 0%; 2 of 20 | 6%; - |
| Orc | 40%; 1 of 20 | 0%; 2 of 20 | 5%; 1 of 20 | 2%; 0 of 20 | 0%; - |
| Wood Elf | 15%; 0 of 20 | 2%; 1 of 20 | 8%; 0 of 20 | 7%; 0 of 20 | 0%; - |
| Halfling | 15%; 0 of 20 | 0%; 0 of 20 | 0%; 1 of 20 | 0%; 0 of 20 | 6%; - |
| Dark Elf | 22%; 1 of 20 | 8%; 0 of 20 | 3%; 1 of 20 | 0%; 1 of 20 | 0%; - |
| Gnome | 10%; 0 of 20 | 0%; 0 of 20 | 0%; 1 of 20 | 0%; 0 of 20 | 0%; - |
| Tomb Kings | 38%; 1 of 20 | 3%; 1 of 20 | 5%; 1 of 20 | 0%; 0 of 20 | 0%; - |
| Chaos Chosen | 25%; 0 of 20 | 0%; 0 of 20 | 8%; 0 of 20 | 3%; 1 of 20 | 0%; - |
| Lizardmen | 42%; 0 of 20 | 5%; 1 of 20 | 0%; 0 of 20 | 3%; 0 of 20 | 0%; - |
| Necromantic Horror | 28%; 0 of 20 | 0%; 1 of 20 | 2%; 2 of 20 | 2%; 0 of 20 | 0%; - |
| Shambiling Undead | 25%; 0 of 20 | 0%; 1 of 20 | 2%; 1 of 20 | 2%; 0 of 20 | 0%; - |
| Black Orc | 27%; 1 of 20 | 5%; 0 of 20 | 2%; 0 of 20 | 0%; 0 of 20 | 0%; - |
| Chaos Dwarf | 33%; 0 of 20 | 0%; 0 of 20 | 3%; 0 of 20 | 0%; 1 of 20 | 0%; - |
| Goblin | 22%; 0 of 20 | 0%; 1 of 20 | 0%; 0 of 20 | 0%; 0 of 20 | 0%; - |
| Khorne | 27%; 0 of 20 | 0%; 0 of 20 | 2%; 0 of 20 | 0%; 0 of 20 | 0%; - |
| Night Goblin | 20%; 2 of 20 | 0%; 0 of 20 | 2%; 0 of 20 | 2%; 0 of 20 | 0%; - |
| Ogre | 37%; 1 of 20 | 0%; 1 of 20 | 2%; 1 of 20 | 0%; 0 of 20 | 0%; - |
| Old World Alliance | 28%; 1 of 20 | 0%; 1 of 20 | 0%; 1 of 20 | 0%; 0 of 20 | 0%; - |
| Snotling | 22%; 2 of 20 | 5%; 0 of 20 | 2%; 0 of 20 | 0%; 0 of 20 | 0%; - |
| Dwarf | 20%; 1 of 20 | 2%; 0 of 20 | 0%; 1 of 20 | 3%; 0 of 20 | 0%; - |
| Nurgle | 27%; 0 of 20 | 5%; 1 of 20 | 2%; 0 of 20 | 0%; 0 of 20 | 0%; - |

Deathbowl was observed only. Its teams pass in about 1% of games and score about 0.25 touchdowns a seat a match; with four seats and rotating opponents, most turns have no chance at all, 0.6 chance turns a game.

## Why the planner does not pass

Each pass chance the planner declined has one main reason; at 7% of Sevens chances it passed. The shares are of the declined chances. The forced-pass result is for Sevens; the other types match it.

| Reason                                                                                                         | Code                                                                                                                                     | Share of chances | Forced pass, no Set Piece | Forced pass, Set Piece held |
| -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------: | ------------------------- | --------------------------- |
| The pass plan exists but is priced at or below zero                                                            | `latePlans.ts:182-186`, `activationContext.ts:92-93`, `activationContext.ts:113-114`, `weights.ts:74`, `weights.ts:82`                     | 48% | -0.43 TD, 1% better | -0.43 TD, 1% better |
| A hand-off or the carrier's own move is worth more                                                             | `activations.ts:135-142`; a carrier who moves loses the Pass for the turn                                                                 | 29% | -0.52 TD, 1% better | -0.20 TD, 6% better |
| The receiver is no nearer scoring than the progress filter needs: 4 squares for a pass, 2 for a hand-off        | `ballActivations.ts:659`, `ballActivations.ts:467`, `ballActivations.ts:741-747`                                                           | 13% | -0.18 TD, 3% better | -0.22 TD, 3% better |
| The receiver has already moved this turn and is not in the end zone                                            | `ballActivations.ts:652-653`                                                                                                               | 10% | -0.11 TD, 9% better | -0.16 TD, 6% better |

The price of a failed pass explains most of the first row. A scoring pass is worth `chance × 100 − (1 − chance) × (turnover + ownDown + ballLoss)`. With every player still to act, the turnover term is 12 plus 6 for each other player, so a failed pass costs 48 + 12 + 60 = 120 and the pass needs a 55% chance to break even. Two of those terms are wrong for a pass. `ownDown` charges 12 for our own player falling, which a failed pass never causes. `ballLoss` charges 60 wherever the ball lands, even beside our own players; on the last turn of a half the coach already uses `finalBallLoss` (`latePlans.ts:142-165`) to charge it only when the opponent can collect and reply. The 17 November lab report named this price as the next study; no result is recorded and the weight has not changed since the planner was written. Since [#426](https://github.com/joe-lloyd/bloodbowl-phaser/pull/426) a held Set Piece is priced in, so a Nurgle Pestigor's pass is valued at 2+ while the card lasts, and a pass that needs the card is no longer below zero: with Set Piece held, the first row's forced pass now loses as much as without it.

The other limits on passing:

- **Deep receivers are narrow.** A receiver goes deep for a pass this turn only into the end zone, at most Long range from where the carrier stands now, by a route at or above `safeMove`, unmarked, and only while the carrier's own scoring chance is below `safeScore` (`ballActivations.ts:308-354`, `activations.ts:237`). For a pass next turn, one receiver goes deep only when the carrier cannot score next turn, and only to squares he can score from without a Rush (`repositionActivations.ts:146-201`).
- **Other receivers are worth a fixed 6.** Receiver squares two to four ahead of the carrier carry `w.receiver` (`repositionActivations.ts:242-248`), whatever the receiver could do from there.
- **A receiver's reach ignores Rushes.** `bestReach` counts only routes at or above `safeMove` (`activationContext.ts:140-146`), so a pass to a player who needs one Rush to score next turn earns no progress for it.
- **Hail Mary Pass is filtered out** (`planner.ts:247`), and a player cannot declare Pass to pick the ball up and throw it, because pick-ups go only through Move, Blitz and Hand-off (`activations.ts:396-409`).
- **Dump-Off is the heuristic's.** Reactions other than Wrestle and Bloodlust return no choice (`decisions.ts:222-242`) and the heuristic accepts them, which is where Dark Elf's throws come from. TG5e covers this.

What the four reasons cost, in touchdowns per 100 Sevens team-matches with comparisons, counting only the best forced pass in each turn where it was clearly better: without Set Piece, priced at or below zero 0.8, outranked 0.0, the progress filter 0.1, a receiver who had moved 0.4; with Set Piece held, priced at or below zero 0.3, outranked 3.3, the progress filter 0.2, a receiver who had moved 0.3. On 29 November the Set Piece row was 9.4 for priced at or below zero; most of what is left with the card is a hand-off or carrier move that outranked the pass. These are upper bounds, because taking the best of noisy tries inflates them.

## Can Hard or Legend pass instead?

Not unless the planner offers the pass first. Hard and Legend search only the planner's best four declarations, and the planner lists only activations worth more than zero (`search.ts:38-57`, `activations.ts:183`). Once a player is acting, both play the planner's continuation (`search.ts:391-394`). Legend differs from Hard only in samples and deadline (`search.ts:26-29`), so it sees the same four options.

A pass made the shortlist at 29% of Sevens pass chances, against 15% on 29 November. Hard then chose it 138 times in 568, where Standard chose it 126. With Set Piece held the counts are 126 and 117 in 425; without it, 12 and 9 in 143. Hard and Standard now mostly agree on the shortlisted pass.

## Rushing

| Game type | Team-matches | Rush-only threats a game | Ended the turn in range anyway | Forced Rushes | Clearly better | Clearly worse | Mean gain |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sevens | 1,920 | 4.0 | 3% | 1,269 | 8% | 13% | -0.020 |
| Street Bowl | 1,920 | 1.8 | 2% | 676 | 5% | 10% | -0.022 |
| Gutter Bowl | 1,920 | 1.4 | 1% | 523 | 3% | 12% | -0.037 |
| Beach Bowl | 1,920 | 3.5 | 2% | 820 | 5% | 20% | -0.039 |
| Deathbowl | 512 | 1.2 | 2% | - | - | - | - |

A rush-only threat came up about four times a game in Sevens and Beach Bowl, and under twice in Street and Gutter Bowl, whose walls and narrow or obstructed pitches leave fewer open squares. The player ended the turn in scoring range anyway in 1% to 3% of cases. Forcing the Rush lost 0.02 to 0.04 touchdowns on average. In Sevens one Rush at 83% and two at 69% came out the same, 0.020 each. Beach Bowl Rushes need a 3+, so its single Rush is 67% and its double 44%. Its single Rush lost 0.040, twice the Sevens loss, and came out clearly worse 20% of the time. Its double Rush falls under the probe's 50% floor for a forced Rush, so only 8 were played. The coach already prices each Rush with the game type's target (`routes.ts:187-192`).

The floor appears in more places than the brief lists. Role squares, including receivers and deep receivers (`repositionActivations.ts:356`), chasing a loose ball (`:376`), withdrawing (`:448`), cage corners (`ballActivations.ts:92`), the end-zone receiver (`ballActivations.ts:314`), assist moves for a hit on the carrier (`blockActivations.ts:348`), foul approaches (`foulActivations.ts:188`), gate helpers (`gateActivations.ts:68`) and feeding support (`feedingSupport.ts:42`) all need `safeMove`. Blitz approaches do not: they are priced by expected value, Rushes included (`blockActivations.ts:205-212`, `blockActivations.ts:237-265`). The carrier keeps both a safe move and its best risky move and lets value decide (`ballActivations.ts:218-246`). On turn five a carrier route into next-turn scoring range is priced with its Rushes (`latePlans.ts:79-98`).

The only roster tweak that ever held on fresh seeds is Halfling `safeMove` 0.82, which lets one 83% Rush through the floor. Lowering the floor for every team to 0.85 lost (`computer-coach.md`, "Safe moves at 85%"). Both fit the measurement: a Rush pays only when something uses it.

## Situational scoring

The planner has no usual scorer to lose. It reads the board at every declaration, and the scorer is whoever holds the ball. Every team-mate is a hand-off or pass target, the deep receiver is chosen by hands among those who can still reach a deep square, and a loose ball goes to whoever prices the pick-up best. When the Dragon Prince is hurt, the next declaration simply has no Dragon Prince in it. What it lacks is a plan that sends a second scorer forward before the first is lost, which is the threat idea below.

| Game type | Last turns with the ball | Scored | No way to score | Only a transfer could score | Transfer tried | Transfer-only turns scored | Untried, per 100 games | Ended one square short |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sevens | 1,993 | 21% | 67% | 178 | 85% | 44% | 1.4 | 1 |
| Street Bowl | 1,961 | 20% | 75% | 52 | 94% | 42% | 0.2 | 5 |
| Gutter Bowl | 1,895 | 20% | 76% | 53 | 79% | 36% | 0.6 | 3 |
| Beach Bowl | 1,883 | 21% | 66% | 161 | 68% | 30% | 2.7 | 0 |
| Deathbowl | 124 | 15% | 67% | 14 | 43% | 14% | 1.6 | 0 |

About a fifth of last turns with the ball score in every game type but Deathbowl, where 15% do. Two thirds to three quarters have no way to score at all, mostly a kick-off received with one turn left. A turn that only a transfer could win is the situational case, and the coach tries the transfer in 68% to 94% of them. The untried ones come to at most 3 games in 100, in Beach Bowl. Deathbowl is the exception: there the coach tried the transfer in 6 of those 14 turns, which fits its 0.25 touchdowns a seat. One square short is not a measurable problem.

## A passing bar per team

The bar has to come from what a stronger coach does on the same boards, not from feel, and it moves when the boards move. Measured today:

| Passing tier, best Short pass | Rosters                                                                                              | Clearly better pass, games, no Set Piece | With Set Piece | Standard now |
| ----------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------: | -------------: | -----------: |
| 70% or better | Elven Union, Imperial Nobility, High Elf, Skaven, Underworld Denizens, Vampire | 5% (2 to 15) | 2% (0 to 8) | 26% |
| 45% to 69% | Bretonian, Human, Witch Elf, Amazon, Chaos Renegade, Norse, Orc, Wood Elf | 2% (0 to 9) | 6% (3 to 13) | 26% |
| under 45% | Halfling, Dark Elf, Gnome, Tomb Kings, Chaos Chosen, Lizardmen, Necromantic Horror, Shambiling Undead, Black Orc, Chaos Dwarf, Goblin, Khorne, Night Goblin, Ogre, Old World Alliance, Snotling, Dwarf, Nurgle | 1% (0 to 5) | 4% (2 to 7) | 26% |

The proposed bar, checked with the probe on every coach change and in every game type:

1. Standard passes in at least half the games in which the stronger coach finds a clearly better pass, and in no more than twice as many games as it does.
2. Forced passes at the chances Standard declines average at or below zero, which they do today. Standard should not give that up to pass more.
3. The bar is re-measured after each change below, because those changes are meant to make passing better. If Elven Union's boards come to look like a passing team's, the stronger coach will want the pass more often and the bar rises with it. The owner's 50% then becomes a test of the boards, not of the pass decision.

Measured on 1 December, the first rule's upper limit fails in every tier: Standard passes in 26% of games, while the stronger coach finds a clearly better pass at a declined chance in 1% to 6%. The two counts no longer measure the same thing. The forced pass tests only the chances Standard declines, so once Standard passes often it cannot say whether those passes were right. Hard can: at the chances where a pass made the shortlist, Hard passed 138 times and Standard 126. The first rule should be read against Hard's passes at the same shortlisted chances: Standard passes at least half as often as Hard and no more than twice as often. That holds today.

## The design

### One idea: the scoring threat

Rushing and passing meet in one quantity: how likely our team is to score next turn through a given player, if he stands on a given square when our turn ends.

- **Reach**: the chance he gets from that square into the end zone next turn if he has the ball. It is the best route chance over his MA and Rushes, from `routesFor` on a board with him moved there (`projectBoard`), with his Sure Feet, Sprint and the game type's Rush target, and discounted for the opponents who can reach him, as `carrierCover` already does.
- **Delivery**: the chance the ball reaches him first. It is 1 for the carrier. For anyone else it is the best of a hand-off, where the carrier can step beside him next turn and he catches, and a pass, where the carrier throws from where it can stand and he catches, with interceptions, Pass, Catch and Set Piece.
- **Threat** is reach times delivery, and the team's threat is the chance that at least one player delivers.

Today four pieces of code each estimate a part of this: `nextTurnReach`, `isDeep`, `bestReach` and `scoreChanceOf`. The threat replaces their guesses in four places: what a receiver square is worth, whether a Rush to it is worth its risk, what a pass or hand-off gains, and what the last turns of a half should set up. The new weights are named in `DEFAULT_WEIGHTS`, so `GAME_TYPE_WEIGHTS` can tune each format or turn one off.

### Every game type on one baseline

The threat is computed from the board the planner already reads, so one baseline covers every format. What differs is the board, and the measurements show it:

- **Sevens**, 20 by 11 and open: the most hand-offs, about 4 Rush-only threats a game, and the only format whose simulation grants Desperate Measures.
- **Street Bowl**, 26 by 7 between walls with a line of scrimmage: more pass chances a game than Sevens but half the hand-offs and under 2 Rush-only threats, because the walls and the narrow street close the open squares. Interceptions already enter `bestThrow` through `notIntercepted`, so crowded lanes cost a pass without a Street rule.
- **Gutter Bowl**, with barricades and obstacles: the fewest chances and threats. Routes already price Reckless crossings (`routes.ts:247`), so a threat behind a barricade is priced as one.
- **Beach Bowl**, on sand: a Rush needs a 3+. Reach uses `rushTarget()`, so a Beach threat that needs a Rush is worth less without a Beach rule.
- **Deathbowl**, four seats on a cross: every distance runs through the seat's own frame (`toGoal`), so the threat works unchanged. The lab cannot play it, so its check is usage only.

Each new number the changes add is a named weight: `threat` for what a unit of team threat is worth on a receiver square, `rushThreat` for whether a Rush may go below `safeMove` to reach one, and `transferLoss` for the share of `ballLoss` a failed transfer pays. `GAME_TYPE_WEIGHTS` then holds an entry only where a format's lab interval lies wholly below zero, for example `rushThreat: 0` for Beach Bowl if its 3+ Rush makes the threat Rush lose there.

### The changes, in order

Each is its own pull request under 1,000 reviewable lines. Each starts from the probe's numbers for the rosters it reaches.

1. **Price Set Piece in passes (TG7a), shipped in [#426](https://github.com/joe-lloyd/bloodbowl-phaser/pull/426).** A held card's pass is priced with 2+ for the throw and the catch, the card pays an option cost for spending a once-a-match card, and the coach accepts it only on a pass it priced with it. Its paired Sevens lab run with Desperate Measures granted gained 0.76 points, 0.33 to 1.19. The probe above shows Standard passing in 40% of the games in which it holds the card, with the stronger coach agreeing.
2. **Price a failed transfer by where the ball lands (TG7b).** A failed pass or hand-off stops charging `ownDown`. `ballLoss` becomes the chance that the opponent collects the loose ball and it matters, from the thrower's square for a fumble and the receiver's for a missed catch: the `finalBallLoss` idea extended to every turn. This is the study the 17 November report left open. About 200 lines.
3. **The threat model and receiver squares (TG6a).** A new `threat.ts` with reach, delivery and threat, and receiver and deep squares valued by the team threat they add, in place of `receiver` 6 and `deep` 20. The `safeMove` floor stays. About 400 lines and tests.
4. **Price the Rush to a threat square (TG6b).** In `roleRoute`, a route below `safeMove` is allowed to a square that raises the team threat, priced by `gamble` with the turnover of the activations still to come, so a receiver rushes late in the turn. The floor stays for cage corners, screens, marks and chases. `isDeep` and the deep receiver count Rushes, priced. About 250 lines. The measurement says this alone loses, so it is judged together with the next change.
5. **Pass to the threat (TG7c).** A pass or hand-off gains the team threat it creates, which replaces the fixed 4- and 2-square filters and `bestReach`. A receiver who moved this turn can take a pass. A receiver the planned transfer needs is held, as `holdsFeedingSupport` holds a Thrall, so the planner does not spend him on a cage corner first. About 400 lines.
6. **The last turns of a half (TG7d).** With one or no turns left and a carrier who cannot reach, the planner sends a receiver into the end zone with priced Rushes and from Long Bomb range, then throws, and prices Hail Mary Pass where it is the only way. About 250 lines.
7. **Let Hard and Legend test the best transfer (TG7e).** The shortlist always keeps the best pass or hand-off the planner priced, even below zero, so the search can overrule the price. Standard is unchanged. About 60 lines.
8. **Per-format tuning.** Where a change above helps one game type and clearly hurts another, a `GAME_TYPE_WEIGHTS` entry turns it down or off there.

Change 1 has shipped. Change 2 corrects a price that is wrong on its face, but the forced passes say that more passing on today's boards loses, so it ships only if the lab agrees; if it loses, drop the `ownDown` charge alone and keep `ballLoss`. Changes 3 to 5 are one experiment in three steps: the measurement shows that neither a Rush nor a pass pays on its own today, so the case for them is that together they create boards where both pay. If 3 to 5 fail the lab, the probe will say which part lost, and the next step is to measure the combined play directly, a receiver rushing and the pass to him in one turn, before trying again.

### How each change is judged

Every change follows the [common proof](../../scripts/coach/policy-lab/README.md): scenario tests through the planner's public entry, with a control where the old choice stays right, and a paired policy-lab run on fresh seeds, led by the per-roster scorecard.

- **Sevens**: `daily-driver.sh full` for changes 2 to 6. Change 1 reaches only teams with Set Piece, so it is judged on a paired run with the new flag, Desperate Measures granted to both sides, over every roster.
- **Street, Gutter and Beach Bowl**: `policy-study/run.ts --game-type street-bowl`, `gutter-bowl` and `beach-bowl` on fresh seeds, focused with `--rosters` only where a change reaches some rosters. Changes 2 to 6 touch hand-offs and receivers as well as passes, so they reach every roster. Beach Bowl's 3+ Rush makes it the strictest test of changes 4 and 6.
- **Deathbowl**: the lab cannot play it. The probe's observation run and the coverage command report its usage.
- **The ship rule** from the common brief: pooled over every game type the change is not below zero, and no game type, and no roster within one, has an interval wholly below zero. A change that helps one type and clearly hurts another ships only with a `GAME_TYPE_WEIGHTS` entry that turns it off where it hurts.

| Change                          | Sevens                                                  | Street, Gutter and Beach Bowl                       | Deathbowl                   |
| ------------------------------- | ------------------------------------------------------- | --------------------------------------------------- | --------------------------- |
| 1, Set Piece                    | Paired run with Desperate Measures granted, all rosters | Only where a team holds the card                     | Usage from the probe        |
| 2, failed-transfer price        | Full lab                                                | Focused run per type, all rosters                   | Usage from the probe        |
| 3 to 5, threat, Rush and pass   | Full lab, judged as one experiment                      | Focused run per type, all rosters                   | Usage from the probe        |
| 6, last turns                   | Full lab                                                | Focused run per type, all rosters                   | Usage from the probe        |
| 7, transfers in Hard's shortlist | Hard against frozen Hard, paired                        | Hard against frozen Hard, paired, per type          | Not measured                |

- **The probe after each change**, in every game type: Standard's passes per 100 games and its share of games with a pass, per roster, against the bar above; forced passes at declined chances still at or below zero on average; Rush-only threats taken, and forced Rushes at or below zero; last turns where only a transfer could score, and how many it tried.

## What the data says about the brief

- "Elven Union 0 passes in 481 chances": the 481 count declarations, repeated through each turn. A stronger coach on the same boards would not have passed in almost all of them.
- "Dark Elf 18 throws and 1 completion": these are Dump-Off throws, not declared passes.
- "Repositioning, chase, block approaches and deep receivers need `route.chance >= safeMove`": blitz approaches are priced by expected value; only the assist move for a hit on the carrier uses the floor. Several other plans do use it, listed above. "Rules out every single unrerolled rush" holds where a Rush needs a 2+; Beach Bowl's single Rush is 67%, and Sure Feet lifts a single Rush to 97%, above the floor.
- "Nurgle should pass in under 1% of games": 27% of its Sevens games now, 42% of those in which it held Set Piece and 4% of the rest. With the card a Nurgle pass is a 2+, and the stronger coach found a clearly better pass at a declined chance in none of Nurgle's 20 games with comparisons.
- "Elven Union should set up and complete passes in more than half": 28% of its Sevens games now, still under half. A stronger coach found a clearly better pass at a declined chance in 1 of its 20 games with comparisons.
- "Rushing to become a scoring threat makes passing worth more": consistent with the data, which is why the design couples them. A Rush to a threat square without a pass that uses it loses about 0.03 touchdowns.

## Limits of these measurements

- The forced pass is thrown at once from the carrier's square, before the rest of the turn. A pass made last, after team-mates have moved, was measured only where the planner itself ended the turn or moved the carrier. Where the planner ended the turn, the forced pass did best, but still lost on average without Set Piece.
- Both lines are scored by `evaluate`, a linear position score fitted on planner self-play, in which passes are rare. It may undervalue a ball in a deep receiver's hands.
- The comparison uses 8 samples, so each single verdict is noisy. The conclusions rest on pooled counts of hundreds of tries.
- Set Piece holding was read at the start of each match. A team that used it earlier still counts as holding it, which can only blur the split.
- Per-team counts outside Sevens are small. The per-type pooled rows are the reliable numbers there.
