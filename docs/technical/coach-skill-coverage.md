# Coach skill coverage

Hard and Legend replay the planner's best four plans through the real engine,
so every skill the engine implements acts in their playouts. The planner builds
that shortlist and plays Easy and Normal on its own, so a skill it does not
price can only change Hard's choice among plans the planner already proposed.
This table says how the planner accounts for each skill and trait in
`src/types/Skills.ts`.

Regenerate the roster counts and the summary with:

```bash
pnpm exec tsx scripts/coach/skill-coverage.ts
```

The script rewrites the last two columns of every row and the summary below. It
fails when a skill in `src/types/Skills.ts` has no row. The other columns are
written by hand.

## Summary

Counted over the 32 rosters in the lab inventory of every game type.

| How the planner accounts for it | Skills |
| --- | --- |
| Coach code | 41 |
| Engine helper | 27 |
| Playouts only | 20 |
| No plan | 3 |
| No move effect | 6 |
| Own plan | 14 |
| Total | 111 |

## What each column means

- **How**: one of these.
  - **Coach code**: code in `src/simulation/ai/` prices the skill.
  - **Engine helper**: the planner calls an engine function that applies the
    skill, such as a roll target from `src/game/rules/rollPreview.ts`.
  - **Own plan**: the planner has a plan that uses the skill.
  - **Playouts only**: the skill changes how a move goes, but the planner does
    not price it, so only Hard's playouts feel it.
  - **No plan**: the engine offers an action or step that uses the skill, and
    no planner plan chooses it.
  - **No move effect**: the skill does not change which move is best.
- **Where**: the file and line that prices it, or why nothing does. Paths are
  in `src/simulation/ai/` unless they name another folder.
- **Native**: rosters whose base build carries the skill.
- **Any build**: rosters where any lab build carries it, including the
  coverage, coherent and Random Primary builds.

## Skills

| Skill | How | Where | Native | Any build |
| --- | --- | --- | --- | --- |
| Catch | Coach code | `chance.ts:81` re-rolls a failed catch; `repositionActivations.ts:121` favours Catch receivers | 8 | 24 |
| Defensive | Engine helper | `BlockValidator.analyzeBlock` at `blockActivations.ts:156` counts assists through `foldCountAssists`; tested in `__tests__/simulation/skill-pricing.test.ts` | 2 | 18 |
| Diving Catch | Engine helper | `rollPreview.catchTarget` adds 1 on a pass, called at `ballActivations.ts:474`; the catch in an adjacent square is not priced | 1 | 14 |
| Diving Tackle | Coach code | `routeRules.ts:214` marks the squares next to a standing diver, and `rollPreview.ts:53` puts the `DivingTackleRule` penalty on a dodge away from them; jump edges do not see it | 1 | 16 |
| Dodge | Coach code | `chance.ts:76` re-rolls a failed dodge; `wrestle.ts:79` reads the block face | 20 | 26 |
| Hit and Run | Coach code | `reactionChoices.ts:243` picks the step after the block | 2 | 9 |
| Jump Up | Engine helper | `movement.standUpCost` at `routes.ts:38`; a block from prone is not planned | 7 | 17 |
| Leap | Engine helper | `rollPreview.jumpTarget` at `jumps.ts:46` | 1 | 13 |
| Safe Pair of Hands | Playouts only | `targetValue` in `blockActivations.ts` counts a downed carrier as a loose ball | 2 | 14 |
| Sidestep | Coach code | `wrestle.ts:168` reads the push squares | 6 | 15 |
| Sprint | Engine helper | `movement.rushAllowance` at `routes.ts:40` | 4 | 17 |
| Sure Feet | Coach code | `chance.ts:78` re-rolls a failed rush | 1 | 16 |
| Dirty Player | Coach code | `foulActivations.ts:54` | 2 | 10 |
| Eye Gouge | Playouts only | the pushed player losing its assists is not priced | 1 | 10 |
| Fumblerooski | No plan | `src/simulation/stepCandidates.ts:89` offers the step; no plan takes it | 1 | 11 |
| Lethal Flight | Playouts only | the landings in `teammateActivations.ts` leave out its armour roll | 0 | 13 |
| Lone Fouler | Coach code | `foulActivations.ts:57` | 0 | 8 |
| Pile Driver | Coach code | `reactionChoices.ts:239` | 0 | 10 |
| Put the Boot In | Engine helper | `FoulValidator.analyzeFoul` at `foulActivations.ts:137` counts assists through `foldCountAssists` | 0 | 9 |
| Quick Foul | Playouts only | `foulActivations.ts` values a foul as the end of the activation, which Quick Foul continues | 0 | 9 |
| Saboteur | Playouts only | the block odds leave out the explosion on a 4+ | 0 | 2 |
| Shadowing | Coach code | `reactionChoices.ts:237` | 3 | 12 |
| Sneaky Git | Coach code | `foulActivations.ts:56` | 0 | 9 |
| Violent Innovator | No move effect | credits a casualty after it happens | 0 | 4 |
| Block | Coach code | `wrestle.ts:43` reads the block faces | 17 | 25 |
| Dauntless | Coach code | `blockActivations.ts:123` mixes the dice won when the `DauntlessRule` roll matches Strength with the dice kept when it fails | 4 | 13 |
| Fend | Playouts only | the blocked follow-up is not priced | 2 | 16 |
| Frenzy | Playouts only | the forced follow-up and the second block are not priced | 13 | 20 |
| Kick | Playouts only | `kickoffChoices.ts:229` aims the kick without the shorter deviation | 0 | 10 |
| Pro | Coach code | `decisions.ts:76` prices the Pro re-roll on block dice; route and pass odds leave it out | 1 | 16 |
| Steady Footing | Playouts only | route odds count a failed dodge or rush as a fall | 3 | 17 |
| Strip Ball | Playouts only | `threatTargets.ts:32` counts it in the threat rating; a push on the carrier is not priced as a strip | 3 | 15 |
| Sure Hands | Coach code | `chance.ts:80` re-rolls a failed pick-up | 7 | 24 |
| Tackle | Coach code | `foundRoute.ts:69` stops the Dodge re-roll; `wrestle.ts:79` reads the block face | 4 | 16 |
| Taunt | Playouts only | the forced follow-up is not priced | 2 | 21 |
| Wrestle | Coach code | `wrestle.ts:46` reads the block faces; `decisions.ts:306` | 4 | 19 |
| Big Hand | Engine helper | `rollPreview.pickupTarget` at `routeRules.ts:167` | 0 | 7 |
| Claws | Coach code | `chance.ts:313` | 4 | 7 |
| Disturbing Presence | Engine helper | `rollPreview.passTarget` and `catchTarget` at `ballActivations.ts:569` and `:474` | 2 | 4 |
| Extra Arms | Engine helper | `rollPreview.pickupTarget`, `catchTarget` and `interceptTarget` | 0 | 5 |
| Foul Appearance | Playouts only | the block odds leave out the block lost on a 1 | 2 | 7 |
| Horns | Coach code | `blockActivations.ts:121` adds the `HornsRule` Strength on a Blitz | 5 | 6 |
| Iron Hard Skin | Coach code | `chance.ts:312` | 1 | 6 |
| Monstrous Mouth | Own plan | Chomp at `replacementActivations.ts:96`; its Strip Ball cover is not priced | 1 | 6 |
| Prehensile Tail | Coach code | `routeRules.ts:213` | 3 | 8 |
| Tentacles | Coach code | `routeRules.ts:191` and `foundRoute.ts:78` add an escape roll from `TentaclesRule.tentaclesHold` before the dodge, which no re-roll can change; jump edges do not see it | 1 | 5 |
| Two Heads | Coach code | `rollPreview.ts:55` | 0 | 7 |
| Very Long Legs | Engine helper | `rollPreview.jumpTarget` at `jumps.ts:46` and `interceptTarget` at `interception.ts:27` | 0 | 5 |
| Accurate | Engine helper | `rollPreview.passTarget` at `ballActivations.ts:569` | 0 | 15 |
| Cannoneer | Engine helper | `rollPreview.passTarget` at `ballActivations.ts:569` | 0 | 6 |
| Cloud Burster | Playouts only | `interception.ts:27` still prices interceptions against the throw | 0 | 7 |
| Dump-Off | Coach code | `reactionChoices.ts:241` | 1 | 9 |
| Give and Go | Playouts only | the reaction falls through to the heuristic, which accepts | 1 | 8 |
| Hail Mary Pass | Own plan | `lastTurns.ts:111` | 1 | 6 |
| Leader | Engine helper | `RerollArbiter.teamRerollAvailable` at `activationContext.ts:47` counts the Leader re-roll | 0 | 8 |
| Nerves of Steel | Engine helper | `rollPreview.passTarget` and `catchTarget` | 2 | 7 |
| On the Ball | Coach code | `reactionChoices.ts:245` | 2 | 9 |
| Pass | Coach code | `chance.ts:83` re-rolls a failed pass; `repositionActivations.ts:171` | 12 | 16 |
| Punt | Own plan | `puntActivations.ts:251` | 1 | 7 |
| Safe Pass | Engine helper | `SafePassRule.safePassHolds` at `chance.ts:52` | 1 | 7 |
| Arm Bar | Playouts only | the extra armour on a dodger leaving its zone is not priced | 1 | 15 |
| Brawler | Coach code | `blockActivations.ts:200` | 2 | 19 |
| Break Tackle | Coach code | `routeRules.ts:141` with `BreakTackleRule.breakTackleBonus` | 2 | 12 |
| Bullseye | Coach code | `teammateActivations.ts:353` | 0 | 15 |
| Grab | Coach code | `wrestle.ts:170` | 1 | 9 |
| Guard | Engine helper | `BlockValidator.analyzeBlock` at `blockActivations.ts:156` counts assists through `foldCountAssists`; `assistRoute` sends helpers only to squares one opponent marks | 1 | 26 |
| Juggernaut | Coach code | `wrestle.ts:120` | 5 | 15 |
| Mighty Blow | Coach code | `chance.ts:315` | 20 | 22 |
| Multiple Block | Own plan | `skillActivations.ts:159` | 0 | 14 |
| Stand Firm | Coach code | `wrestle.ts:185` | 7 | 20 |
| Strong Arm | Coach code | `teammateActivations.ts:125` | 2 | 18 |
| Thick Skull | Coach code | `foulActivations.ts:34` for fouls; block injury odds count casualties only | 19 | 21 |
| Always Hungry | Coach code | `teammateActivations.ts:128` | 6 | 6 |
| Animal Savagery | Engine helper | `activationGates` at `gateActivations.ts:26` | 2 | 2 |
| Animosity | Playouts only | the refused pass or hand-off is not priced | 2 | 2 |
| Ball & Chain | Own plan | `ballAndChainActivations.ts:165` | 2 | 2 |
| Bloodlust | Own plan | `feeding.ts:39` | 1 | 1 |
| Bombardier | No plan | `src/simulation/stepCandidates.ts:432` offers the throw; only the heuristic fallback values a bomb | 1 | 1 |
| Bone Head | Engine helper | `activationGates` at `gateActivations.ts:26` | 6 | 6 |
| Breathe Fire | Own plan | `replacementActivations.ts:95` | 0 | 0 |
| Breathe Fire (Ice) | No move effect | the engine has no rule for it | 0 | 0 |
| Chainsaw | Own plan | `replacementActivations.ts:94` | 1 | 1 |
| Decay | No move effect | acts on the injury roll after a casualty | 2 | 2 |
| Drunkard | Engine helper | `rollPreview.rushRollModifier` in `rushTarget` at `routeRules.ts:104` | 1 | 1 |
| Hatred | Playouts only | the block odds leave out its Player Down re-roll | 2 | 2 |
| Hypnotic Gaze | Own plan | `gazeActivations.ts:179` | 1 | 1 |
| Insignificant | No move effect | limits rosters and line-ups only | 2 | 2 |
| Kick Team-Mate | Own plan | `teammateActivations.ts:416` through `src/game/rules/throwTeammate.ts` | 1 | 1 |
| Loner | Engine helper | `LonerRule.lonerTarget` at `chance.ts:57` | 14 | 14 |
| My Ball | Coach code | `lastTurns.ts:67`; `pickupActivations.ts:33` | 2 | 2 |
| No Ball | Coach code | `board.ts:277` | 4 | 4 |
| Pick-Me-Up | Playouts only | standing prone team-mates up at the end of the turn is not priced | 2 | 2 |
| Plague Ridden | No move effect | acts after a casualty | 1 | 1 |
| Pogo | Engine helper | `rollPreview.jumpTarget` at `jumps.ts:46` | 2 | 2 |
| Projectile Vomit | Own plan | `replacementActivations.ts:92` | 6 | 6 |
| Really Stupid | Engine helper | `activationGates` at `gateActivations.ts:26`; `gateActivations.ts:45` adds the steadying team-mate | 7 | 7 |
| Regeneration | Coach code | `chance.ts:307` | 11 | 11 |
| Right Stuff | Own plan | `teammateActivations.ts:416` through `src/game/rules/throwTeammate.ts` | 12 | 12 |
| Secret Weapon | No move effect | the sending-off comes after the drive | 2 | 2 |
| Stab | Own plan | `replacementActivations.ts:93` | 3 | 3 |
| Squig Rage | Engine helper | `activationGates` at `gateActivations.ts:26` | 1 | 1 |
| Squig Restraint | Engine helper | `activationGates` at `gateActivations.ts:26` finds the herder through `SquigRageRule` | 1 | 1 |
| Stunty | Coach code | `rollPreview.ts:51`; `chance.ts:303` | 13 | 13 |
| Swoop | No plan | `planner.ts:291` takes only throws without a Swoop facing | 1 | 1 |
| Take Root | Engine helper | `activationGates` at `gateActivations.ts:26` | 2 | 2 |
| Throw Team-mate | Own plan | `teammateActivations.ts:416` through `src/game/rules/throwTeammate.ts` | 12 | 12 |
| Timmm-ber! | Playouts only | the stand-up roll of a slow player is not priced | 2 | 2 |
| Titchy | Coach code | `routeRules.ts:235`; `rollPreview.ts:54` | 3 | 3 |
| Trickster | Playouts only | the defender's step away before the block is not priced | 0 | 0 |
| Unchannelled Fury | Engine helper | `activationGates` at `gateActivations.ts:26` | 4 | 4 |
| Unsteady | Engine helper | `src/game/rules/actionAvailability.ts:519` never offers it Secure the Ball | 6 | 6 |

## Next batch

The skills the planner leaves to the playouts, most carried first, counted in
any build:

1. Taunt (21), Frenzy (20) and Fend (16): the follow-up after a push. One
   change to the block value covers all three.
2. Steady Footing (17): the second chance on a failed dodge or rush, in
   route odds.
3. Arm Bar (15) and Strip Ball (15): Arm Bar's extra armour on a failed dodge,
   and the ball a push takes from the carrier.
4. Safe Pair of Hands (14) and Eye Gouge (10): what a knockdown leaves behind.
5. Lethal Flight (13), Kick (10), Quick Foul (9) and Give and Go (8).
6. Guard's assist move: `assistRoute` should let a Guard player assist from a
   square that two opponents mark.
7. Diving Tackle and Tentacles on jump edges.
