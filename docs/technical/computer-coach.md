# The computer coach

The computer coach plays one side of a local match. Choose "Versus
computer" for Player 2 on the team selection page. The same coach plays in
the simulator as `planner`:

```bash
pnpm sim bench --coach planner --vs heuristic --games 200
```

The online house bot plays the Hard coach on 3 Node worker threads
(`scripts/house-bot/README.md`). Local and online computer turns
share `src/network/computerCoach.ts`, including animation pacing and pending
choices such as block dice, pushes, follow-ups and re-rolls. The online bot
sends the chosen commands through its lockstep session, so the other peer
executes the same actions. Its runner handles the lobby and opening
toss; it does not choose gameplay actions or rewrite movement destinations.

## How it decides

The coach sits behind the simulator's `Coach` seam
(`src/simulation/coach.ts`). It picks one of the candidates the engine
offers and never builds a command itself. Its code is in
`src/simulation/ai/`:

| File                              | What it owns                                                        |
| --------------------------------- | ------------------------------------------------------------------- |
| `board.ts`                        | One read of the engine per decision: players, ball, tackle zones    |
| `chance.ts`                       | Dice maths: rolls, re-rolls, block dice                             |
| `routes.ts`                       | The safest path to every reachable square                           |
| `jumps.ts`                        | Jump edges for the route search, priced by the engine's jump target |
| `activations.ts`                  | Valued activation proposals, target identity and continuation       |
| `activationContext.ts`            | What every activation is judged against: routes, turnover cost      |
| `ballActivations.ts`              | Scoring, carrying, hand-offs, passes, receivers and pick-ups        |
| `blockActivations.ts`             | Blocks, blitzes and the assists for a hit on their carrier          |
| `repositionActivations.ts`        | Role squares around the ball, chasing it, and standing up           |
| `skillActivations.ts`             | Capability registry, Secure the Ball and Multiple Block plans       |
| `ballAndChainActivations.ts`      | Ball & Chain swings: facing, collisions and Rush falls              |
| `fumblerooskiActivations.ts`      | Fumblerooski drops for a faster team-mate                           |
| `gazeActivations.ts`              | Gaze targets that improve an available teammate's follow-up         |
| `teammateActivations.ts`          | Throw Team-mate aims, landings and launch readiness                 |
| `bombActivations.ts`              | Bomb aims priced by the blast, scatter, catches and fumbles         |
| `gamePlans.ts`                    | Per-match game plans and close-call variety for Standard            |
| `feeding.ts`, `feedingSupport.ts` | Vampire endpoints and native Thrall support preparation             |
| `latePlans.ts`                    | Sevens scoring horizon, opponent replies and persistent player loss |
| `decisions.ts`                    | Block dice, re-rolls, push squares, follow-ups, Set Piece and more  |
| `reactionChoices.ts`              | Shadowing, Pile Driver, Dump-Off, Hit and Run and On the Ball       |
| `playerWorth.ts`                  | A player's worth for the rest of the match, and the worth of a hold |
| `healingChoices.ts`               | Apothecary, potions, Sawbones and Bribes                            |
| `measureChoices.ts`               | Grudge Match, Sports Espionage and the Discarded Banana Skin        |
| `prayerChoices.ts`                | You Dope!, Hangover, Team Captain and the prayers that pick a player |
| `wizardChoices.ts`                | Sports-Wizard and Novice Wizard spells and targets                  |
| `actionChoices.ts`                | Interceptions and Foul assists                                      |
| `proReroll.ts`                    | Pro and Brawler re-rolls on block dice                              |
| `setupChoice.ts`                  | Which setup to use when kicking and receiving                       |
| `../setupCandidates.ts`           | The setups on offer, with players assigned and moved                |
| `weights.ts`                      | Every number its judgement rests on, as one plain object            |
| `planner.ts`                      | The `Coach`: maps the best activation onto a candidate              |
| `evaluate.ts`                     | The trained score of an end position, for the lookahead             |
| `search.ts`                       | The lookahead: tries the planner's choices against others on copies |
| `difficulty.ts`                   | The levels on the team selection page and the competition builder   |

At each decision the coach re-reads the board and lists whole activations:
which player, which action, the target square, the full path and its value.
Useful preparation includes a Gaze that improves a teammate's scoring or
carrier-hit line and a Thrall moving into a Vampire's future feeding range.
Runs, transfers, hits, pickups and positioning now compete by expected value.
The old safety tiers break ties; they cannot automatically suppress a better
pass behind ordinary carrier movement. Ending the turn remains an alternative
when no useful activation is available.

Small capability modules propose the same activation objects for declarations
and continuations. Secure the Ball uses its ordinary D6 and excludes Sure Hands
rerolls; an actual scoring route after a normal pickup remains an alternative.
Multiple Block prices both targets with the Strength reduction and combined
attacker-down risk. Vampire movement prices feeding at its endpoint, keeps the
ball holder out of preferred bite targets, and can prepare native Thrall support
before moving the carrier. These bounded plans do not implement every skill's
best multi-turn use. The [policy study](../../scripts/coach/policy-study/README.md)
describes the frozen-generation comparison and remaining tactical modules.

Throw Team-mate prices every Quick or Short aim over the engine's own dice:
the Passing Ability Test, three Scatter rolls or two for a Superb Bullseye throw, the Landing roll,
crashes and Always Hungry. A thrown carrier who lands in the end zone scores.
One who lands short and has not acted may run in, so a goblin thrown from ten
squares out can still score that turn. On the last turn a dropped ball costs
only an opposing reply that changes the result, as for a final scoring run.

A Bombardier prices every aim the legal list offers, Quick and Short, in two
passes. The fast pass reads two hit tables built when the module loads: one
for an accurate throw, which hits the aim and each neighbour on a 4+, and one
for the three-step scatter combined with the blast, which reaches four
squares. An aim's quick value sums each player's worth times his chance to
be hit, over every player within four squares, from the accurate and
inaccurate odds that the range ruler, the Bombardier's markers and the
weather give. It takes off the share that a player standing on the aim
catches, and adds the fumble. The best three aims go to the exact pass,
which follows the 3 December bomb study's model: the best interceptor on an
accurate or an inaccurate throw, the scatter that stops at the pitch edge, a
Catch roll by any player with a tackle zone on the landing square, and the
throw-back at the catcher's nearest opponent, chained up to the engine's
five rethrows. An opponent hit is worth what `targetValue` gives a
knockdown, less `contactBonus`, the cage-break and carrier terms that count
on the blocker standing next to the target afterwards. An opponent already
down is worth only his casualty chance. Our own players cost a knockdown,
their casualty chance and, for the carrier, the ball. A fumble blows up in
the thrower's square, and a fumble by our own team also costs the turnover,
priced as for any failed roll by the team-mates' plans still to come. A bomb
aimed within two squares of the ball earns `keptBack` like a block there, so
it can go before the team-mates who would react to it. Nothing is filtered out:
a marked Bombardier and our own players in the blast are priced. The coach
throws at the best aim when it is worth more than zero and more than his
other activations. The engine allows one bomb a team turn, and the legal
list stops offering it after one.

Two plays set up the next turn. A throw is worth its fumbles only when
nothing safer can score, so on turn five a thrower walks beside a Right Stuff
carrier within a throw and a run of the end zone, and that carrier values
standing next to one. Under Standard's flank game plan, one runner, the
fastest player without the ball, goes wide of a pressed carrier, to the side
with fewer defenders near it. It cost the best planner 0.75 points of points
share over 5,184 paired games, so the planner and the search levels do not
send one. It takes
only squares off the sideline that the carrier can reach next turn by a Quick
or Short Pass or a hand-off, and that the runner can score from. Passes and
hand-offs count escaping that pressure as gain, so a sideways ball to the open
flank competes with forward progress.

The coach keeps the chosen activation's target per game. Continuation rebuilds
the remaining route from the observed square and ends preparation at its target.
Changed possession, turns, actors or unavailable routes invalidate that intent.
Search distinguishes plans sharing one declaration and primes the same coach
with the trial target, including in browser workers.

On turn five, carrier routes can prepare a turn-six score with necessary
rushes. On turn six, incomplete distance gains lose their attack value while
supported scoring attempts keep theirs. A scoring transfer competes against
the complete handoff or running alternative. Receivers stop taking generic
forward positions when only an end-zone play can help. The coach takes an
available equalizer instead of stalling while behind.

The opponent's authoritative turn count controls reply risk. When the supported
scoring horizon is out of reach, safe withdrawals compete with defensive
actions. Persistent late-half defence avoids gratuitous marking when the
opponent also has no supported scoring reach. Favourable hits remain available.
Exposure uses the actual opponent's Strength, assists and casualty
odds. Persistent matches raise the cost for valuable players. This is a bounded
geometry and immediate-contact model; it does not prove every multi-player
scoring chain impossible or forecast a whole season.

Passing estimates include Pass and Catch skill rerolls and the actual spent
skill ledger. Approach, throw, catch and receiver movement share one team
reroll. Moving during a Pass declaration commits the team's allowance but does
not remove that active player's throw candidates. The public-entry regressions
in `__tests__/simulation/turn-plans.test.ts` check the completed scoring play,
receiver preparation and the safer direct-run counterexample.

A passer may throw from his own square or from any square he can reach. The
pass is priced over the whole sequence, the walk's Dodges and Rushes included,
so a square behind two 3+ Dodges competes on what the throw from it is worth.
Until 4 December only squares he reached at least `safeScore`, 70%, of the
time counted, which could hide the only scoring pass of the last turn. To save
time, `throwSpots.ts` drops a square when another is at least as good for the
same pass on every count: a throw as easy, no more chance of an interception,
and a walk whose dice are among its own. On the last turn of a half, when the
opponent has no turn left, the carrier's cover is worth nothing, so escaping
his markers no longer outbids the throw.

Paths are searched by the chance of making every Dodge, Jump, Rush and
Pick-up on the way, not by distance. Positioning moves are judged without
the team re-roll, so a re-roll spent on a cage corner is still there for the
pick-up, unless the team holds more re-rolls than it has turns left after
this one. Then a positioning move counts the re-roll too. Only a block on
the ball carrier counts the re-roll otherwise, and only while the team has
one left this half. Counting the re-rolls left rather than the ones bought
took 51.1% of the points against the planner that counted the bought ones,
±0.8 over 1000 mirrored seed pairs, and cut its turnovers from 25.3% of
turns to 23.1%.

### Pricing risk across the turn

No odds floor drops a move. Since 2 December a positioning move, an
assist, a foul approach or a Thrall's move keeps any route whose priced
value is positive. Before, every route under `safeMove`, 92%, was dropped
whatever it gained. `safeMove` and the other thresholds now only label a
plan `risky`, and that label breaks ties between plans of equal value.

A failed roll costs what the turn loses. The coach first prices every
player's plans as if each were the turn's last activation. A risky plan
then pays, on failure, the priced value of every team-mate's best plan
still to come, plus what the team is left exposed to: `turnoverBase` for
the fallen player's place, a fallen marker who frees their carrier
(`turnoverMarker`), and three terms that are off for now (`turnoverRerolls`,
`turnoverCarrier`, `turnoverBehind`). A risky action first costs every safe
move after it, and the same action last costs little.

`turnValue.ts` ranks a plan by the value of the whole turn if that plan
goes now: its own price plus the team-mates' plans it leaves possible. A
once-per-turn action, a thrown team-mate and a team-mate's plan that needs
the actor drop out of what the turn keeps. An uncertain action near the
ball, such as a block, a bomb, a pick-up, a carrier move or a pass, earns
`keptBack` for each team-mate still to act, since they can react to how it
turns out. So safe moves usually go first, risky ones last, and a block or
pick-up that tells the rest what to do can still go early.

The team-mates' plans hold each once-per-turn action at most once: one
Blitz, one Foul, one Pass and one Hand-off, given to the team-mates who gain
most by them. The same count prices what a failed roll loses. Until 4
December the turn added every team-mate's best plan, so when five players
could blitz their carrier it counted five Blitzes. Any move by a sixth player
kept all five, while the Blitz itself paid for the four it spent. The coach
moved everyone else first and blitzed last, or not at all.

TG11's miner had found the search blitzing where the planner moved a
support player on 428 boards, and where it blocked on 66. Repriced on the
held-out half of those boards, the planner now takes the search's choice,
or one within its noise, on 33.0% of the move-to-blitz boards and 18.8% of
the block-to-blitz boards, from none. Over all 2,704 held-out boards
agreement went from 75.0% to 76.1%, and the chosen option's saved mean rose
by 0.0028 touchdowns a decision, ±0.0019. On the 628 held-out boards where
the planner's choice had the best mean and was not a Blitz, it kept 96.7%.
The planner blitzes at 31% of these declarations, from 16%.
`scripts/coach/disagreements/reprice.ts` replays the measure.

Knocking down their carrier adds `stopScore` times a touchdown times his
chance to reach our end zone next turn. A Goblin then blocks uphill into
an Ogre carrier who would score next turn, and leaves one who cannot.
Bloodlust on a block or blitz costs the feeding turnover at the square the
hit ends on, and a Thrall can move there first. A Vampire who failed his
roll takes no role move, since he ends Distracted unless he bites.

The change went through all three lab stages on 3 December, against main
21fffe223:

- The planner screen took +1.07 points share, −0.12 to +2.21, over 3,840
  games.
- The Hard pilot on 10 pairs per game type took +1.76, −2.72 to +6.25.
- The full Hard lab on 39 pairs per game type, 1,240 games, took +1.53,
  −0.81 to +3.83, or +0.92 net of luck. By game type it was Sevens +0.16,
  Street Bowl −0.16, Gutter Bowl +1.60 and Beach Bowl +4.49, +0.36 to
  +8.28. No game type and no team-feature bucket lay wholly below zero.
- Street Bowl lost one pair to an engine finding.

The Halfling override, `safeMove` 0.82, went with it.

The priced coach is slower. At Hard it took about twice frozen main's time
per decision in the lab, which plays with no deadline. The browser gives Hard
1.5 seconds per decision, and an action declaration took 2.9 seconds on
average for the priced coach against 1.5 for main, under lab load. So in the
browser, Hard will cut its search short more often than the lab tested.

### Playing to its roster

The coach reads its own team at every decision, beyond the skills and
characteristics that set the odds of each roll:

- A square of progress counts six over the team's mean MA, because a square
  is a share of a turn's move. Dwarfs value a square about 1.4 times as much
  as a team of MA 6, and Skaven about 0.85 times.
- A block adds its chance of causing a casualty, times 40 points. The chance
  comes from the target's armour, Mighty Blow, Claws, Stunty and
  Regeneration, on the Sevens injury table.
- A Brawlin' Brutes team earns 3 SPP for a Casualty and 2 for a Touchdown,
  so it values a casualty 2.25 times as much as other teams do.

### Who to hit

`threatTargets.ts` rates every opposing player at every decision by how much
his team needs him. His ball-handler quality comes from his pace, his pick-up
and dodge rolls, his passing and his ball skills: Sure Hands, Catch, Extra
Arms, Big Hand, Dodge, Sprint, Sure Feet, Stunty and Titchy. No Ball makes it
zero, and Really Stupid, Bone Head, Unchannelled Fury and Animal Savagery cut
it. A loose ball within his reach raises it. His removal value is how far his
team's chance that someone can still carry the ball drops without him, so the
last fast handler is worth nearly his whole quality and one of five is worth
almost nothing. While we hold the ball the same sum runs over the players who
could reach and knock down our carrier.

Blocks, blitzes, Multiple Block, kick-off blitzes and fouls add these values
through `scorerDown`, `scorerOut` (when he leaves the pitch), `scorerNearBall`
and `stopperDown`, on top of the carrier, cage-break and casualty terms. The
target's Strength still adds a point per ST through `targetStrength`: a study
of 1,200 paired games without it took 49.2% of the points, with a 95%
interval of 47.5 to 50.8. Nothing here is fixed for the match, so as a
Snotling team loses its Snotlings the coach turns on the ones left, and
leaves the Trolls and Pump Wagons, who rarely score.

Over 5,376 paired games against the coach before it, on fresh seeds, the
change took 50.5% of the points, with a 95% interval of 49.7 to 51.2. No
roster's change lay wholly below zero. On the same schedule Standard, with
its game plans, took 48.0% against the old planner, where the old Standard
took 47.4%. It changed the target of about one hit in 26, and one in 12 of
the hits on Snotling and Goblin teams.

### Ball & Chain

`ballAndChainActivations.ts` prices a Fanatic's or Squig Wrangler's swing
square by square, with the engine's dice. The coach picks a facing, and the
Throw-in Template sends him straight on or one square to either side, a
third of the time each. A standing opponent in that square takes a Block at
his target value, with assists, and the Fanatic follows him in. A player
lying down is pushed and takes an Armour roll. A team-mate takes a Block too:
the coach takes a Push if one is rolled, but a knocked-down team-mate, a
knocked-down Fanatic, a Fanatic off the pitch and a failed Rush each cost a
Turnover. A wall, a market stall or a sewer pit stops him where he stands,
which costs the square and nothing else. After each square the coach takes
the best facing or ends the activation, so a Fanatic beside opponents swings
into them and one inside his own cage waits.

He swings when that is his team's best activation, so no rule fixes his
place in the turn. On 29 November, replays of 9,612 swings by this coach in
lab games of all four two-team types asked whether he goes too late, after
team-mates have moved into his path. He went first in about a third of
turns after a drive's first. A lurch hit a team-mate who had moved earlier
that turn 0.3 times per 100 lurches in Gutter Bowl, 0.5 in Street Bowl, 1.8
in Sevens and 1.9 in Beach Bowl, against 25 to 37 blocks on standing
opponents. The
coach pushes a team-mate rather than knock him down, and about one team-mate
per 100 swings ended up down. The most was in the kicking team's first turn
of a Sevens or Beach Bowl drive, where he usually goes fourth or later: about
15 of every 100 swings there hit a team-mate who had just moved, but those
turns hold only a few hundred swings. Swinging first has its own risk:
when the planner chose to declare him first in a later Sevens turn, he
turned the ball over 13% of the time, against 7% when he went fourth or
later, and a turnover loses the rest of the turn. That is what happened
under the planner's own order, not a test of forcing him first. With so few
hits on team-mates who had moved, nothing was tested, and the order stays
with the planner's values. `scripts/coach/policy-lab/swings.ts` counts these
in a lab stage.

Over 1,536 paired games on three fresh seeds, every one with a Goblin or a
Night Goblin team, the change took 52.4% of the points against the coach
before it, with a 95% interval of 51.3 to 53.6. The Night Goblins' points
share rose 12.0 points, 5.1 to 19.1, and the Goblins' 2.4, 0.6 to 4.4.
Night Goblins now swing 4.5 times a match and Goblins 0.8 times. Before,
they never did.

The same change on Street, Beach and Gutter Bowl pitches, on 29 November,
against the coach before it, on three fresh seeds per game type. Each type
played 1,536 games with a Goblin or Night Goblin team. Changes are points
share, with 95% intervals:

| Game type   | Points share        | Night Goblin         | Goblin             | Swings per 100 team-matches  |
| ----------- | ------------------- | -------------------- | ------------------ | ---------------------------- |
| Street Bowl | 53.2%, 51.8 to 54.6 | +12.0, +3.2 to +20.5 | +4.4, +2.2 to +7.0 | Night Goblin 643, Goblin 181 |
| Beach Bowl  | 51.5%, 50.4 to 52.6 | +8.6, +2.2 to +15.3  | +1.0, −0.9 to +3.0 | Night Goblin 482, Goblin 75  |
| Gutter Bowl | 51.7%, 50.4 to 53.0 | +8.6, +0.6 to +16.4  | +1.6, −0.5 to +3.9 | Night Goblin 651, Goblin 129 |

Street Bowl, where teams start face to face, gains the most. The first
Gutter Bowl run was not a fair measure: a lurch could leave the Fanatic on a
market stall or sewer pit, and the lab dropped 432 of its 1,536 games for it.
After the engine fix, the Gutter Bowl row was played again on three fresh
seeds, against main with only the Ball & Chain plan turned off. None of its
1,536 games had an engine finding, and none were dropped. No game type has
an interval wholly below zero, and pooled over the three types the change
took 52.1% of the points, 51.4 to 52.8. Goblin counts every Goblin build,
and only the weapons build fields a Fanatic.

### Bombs

A first generator threw only a Quick bomb from an unmarked Bombardier, priced
from the engine's odds. It was tried in every game type on 29 November,
against the coach without it. Only the
Goblin weapons build fields a Bombardier in the lab's drafts, in every game
type. Snotling teams there have no Fungus Flinga. Each type played 1,152
games with a Goblin team, on three fresh seeds. Beach Bowl's first three
seeds put Goblin wholly below zero, at −1.0, −1.9 to −0.1, so it played three
more, which came out at +0.8, −0.3 to +2.1. Its row pools all six:

| Game type   | Goblin             | Bomma teams        | Bombs per 100 Goblin team-matches | Opponents in reach, knocked down per bomb | Own players down per bomb | Turnovers |
| ----------- | ------------------ | ------------------ | --------------------------------- | ----------------------------------------- | ------------------------- | --------- |
| Sevens      | −0.4, −1.5 to +0.6 | −1.3, −4.4 to +1.8 | 15.5                              | 1.56, 0.72                                | 0.71                      | 31%       |
| Street Bowl | 0.0, −0.8 to +0.7  | 0.0, −2.3 to +2.0  | 6.6                               | 1.61, 0.92                                | 0.66                      | 32%       |
| Beach Bowl  | −0.1, −0.8 to +0.7 | −0.3, −2.4 to +2.1 | 12.5                              | 1.49, 0.83                                | 0.57                      | 25%       |
| Gutter Bowl | +0.2, −0.4 to +0.8 | +0.9, −2.1 to +3.4 | 6.1                               | 1.34, 0.71                                | 0.57                      | 29%       |

Pooled over the four types the bombs took 50.0% of the points, 49.7 to 50.2,
and no game type showed a clear benefit. A bomb catches no more opponents where
teams line up face to face, and the coach throws fewer there. One likely
reason, not yet measured: this generator throws only from an unmarked
square, and a line of scrimmage marks the Bomma more often. The Gutter Bowl
row lost 160 of its games to the same stall and pit findings. Its turnovers
include a bug fixed on 3 December: an opponent who caught the bomb and
fumbled the throw back ended the bombing team's turn.
`scripts/coach/policy-lab/bombs.ts` counts what each bomb catches.

### Reactions and Pro

`reactionChoices.ts` answers the reactions the engine offers. Before it,
every reaction but Wrestle and Bloodlust went to the heuristic coach, which
took all of them. Each answer uses the engine's own rule for what happens
next and the planner's values for the board:

- Shadowing follows the dodger unless the shadower carries our ball or his
  square holds a role worth more than the one beside the dodger, such as a
  cage corner or a mark on their carrier.
- Pile Driver fouls the player the block knocked down when the foul, priced
  as any foul is, beats going prone, a dropped ball and the rest of a Blitz.
- Dump-Off throws when the Quick Pass and catch keep the ball more often
  than the carrier stays up under the block or block replacement.
- Hit and Run takes the engine's square when it is worth more than the
  square he stands on, so a player marking their carrier stays.
- On the Ball runs at the kick-off when the engine's path ends nearer the
  ball. Before a pass, it runs when marking the receiver spoils enough
  catches to pay for the dodges on the way.

`proReroll.ts` re-rolls one block die with Pro when that raises the
expected value of the face the chooser keeps. Pro needs a 3+, and a miss
leaves the dice as they were and closes every other re-roll, so it comes
before a team re-roll when the attacker would fall.

Kick asks only during a Punt, which the planner does not yet declare.
Fumblerooski is offered as a step during a carrier's Move: he may leave
the ball on a free square beside him with no Turnover. Any player with
the skill can do it, whatever his team. The drop is priced on the
receiver's real routes and pick-up odds, his run or score from the ball's
square, and the pace a faster holder gives the next turns, minus the plan
the receiver gives up. It competes with the carrier running on and, when
he could still declare one, with a Hand-off to the same team-mate priced
the same way but with the catch's odds: Disturbing Presence, the
receiver's markers, Catch and the weather. A Hand-off or Pass to a
team-mate an Animosity player names needs a 2+, so those plans count
five sixths of their value. So the drop wins where the owner's plays
apply: a catch worse than the pick-up, Animosity, a Hand-off already
spent, or a lineman who picked the ball up during his Move ferrying it to
a runner. A carrier who would stall can also leave the ball on a safe
square beside him, priced against the crowd's roll. The three attempts
before this one cost Elven Union 3.7, then −0.2, then −1.76 points share
in Sevens. The third dropped the ball 47 times in 100 Sevens games, mostly
in place of a Hand-off it never compared. This one, over every Elven
Union game in the lab's four game types, 1,024 games on 4 December, took
−0.15 points share, −1.03 to +0.73, with no game type wholly below zero.
It dropped the ball 37.5 times in 100 Sevens games and about 24 in the
others, nearly all as a ferry or chain or where the catch was worse than
the pick-up.

Since 5 December the carrier's cover counts for nothing on the last turn of
a half, once the opponent has no turn left. With a reply still to come, the
scenario boards still drop beside a Disturbing Presence and for a Chaos
Chosen player given the skill. Past Animosity's 2+ the drop no longer wins:
its earlier win came from valuing cover with no reply left. A lineman still
ferries a loose ball to the runner on the last turn, but with a reply left
the runner fetches it himself.

Over 5,376 paired games on fresh seeds in Sevens, the change took 0.6 points
more of the points share than the coach before it, with a 95% interval of
-0.2 to +1.5. Over 1,696 in Street Bowl it took 0.4 more, -2.0 to +3.0.
Over 5,176 in Gutter Bowl, played after the engine fix with every roster that
holds one of these skills, it took 0.6 more, +0.1 to +1.0. One eight-game
block was dropped there because a Chameleon Skink ended on an obstacle. No
roster's change lay wholly below zero. Night Goblins gained 10.9 points in
Street Bowl, 2.3 to 20.3, and Dark Elves 4.0 over Sevens and Street Bowl, 0.8
to 7.3. In Gutter Bowl Dark Elves gained 7.3, 2.6 to 12.5, and Chaos Chosen
7.3, 3.3 to 12.0. Per 100 team-matches of the rosters that hold each skill
in Sevens, Hit and Run fell from 104 uses to 50 and Dump-Off from 20 to 3,
while Pro went from none to 26.

### Set Piece

Set Piece is a Desperate Measure. While a team holds it, the engine offers it
on every Pass but a Hail Mary Pass. Accepted, the throw is Accurate on a 2+
and a team-mate catches on a 2+, whatever the PA, AG and markers.
Interceptions are rolled as usual. `passTo` in `ballActivations.ts` prices a
held card's pass twice, with the engine's targets and with 2+ for the throw
and the catch, and keeps the better. The card pays `setPiece`, 10 by default,
for spending a once-a-match card, so a pass already on a 2+ keeps it. At the
offer, `decisions.ts` finds the pass the planner is throwing and accepts the
card only when that pass was priced with it. Before, the heuristic took the
card on the first pass of the match.

Only Sevens sells Desperate Measures, and only Sevens simulations grant them,
so no team holds the card in Street, Gutter or Beach Bowl or in Deathbowl.
The lab grants them with `--desperate-measures`.

A paired Sevens run with the flag, against the coach before the change and
over 5,376 games on fresh seeds, took 50.8% of the points, a change of
+0.76 points with a 95% interval of +0.33 to +1.19. No roster lay wholly
below zero. The coach played the card 907 times and declined it 14 times,
against 73 times for the heuristic. It passed 1,052 times instead of 136,
and scored in the same turn after 485 of those passes instead of 60. The
other game types play identical games, because no team there can hold the
card.

### One-off choices

Since 4 December the coach prices the choices it meets a few times a
match, where it used to take the first offer, a random player or a fixed
rule. Each choice weighs what it does now against keeping the resource.

A player's worth for a half is `ownDown` scaled by his value over 50,000,
plus `scorerOut` times his share of his team's ball handling and
`stopperDown` times his share of its tackling, the shares from
`threatTargets.ts`. It scales with the turns left in the match. In a
league, a lasting injury or a death adds `seasonInjury − 1` times the
value term. A league means what `carriesInjuries` in `injuryRules.ts`
says for the player's team: a competition fixture in a league advancement
mode. Friendlies carry nothing, with or without progression.

Keeping a resource is worth the chance that a better use comes in the
turns left, times what that use is worth then. Each later use has a rate
per turn: `hurtRate` for injuries, `sendOffRate` for send-offs,
`turnoverRate` for turnovers and `carrierThreatRate` for their carrier
coming within reach while he threatens to score. A Secret Weapon is sent
off at every drive's end, so a Bribe is kept for a costly one. The lab's
own Sevens games set three of them: 0.0005 send-offs per player and turn,
0.28 turnovers per turn, and their carrier stepping into a tackle zone
about once in two matches, 0.05 a turn. `hurtRate`, 0.04, is an estimate.
With the first guesses, ten times as many send-offs and six times as
many carrier chances, the coach kept Grudge Match and the Banana Skin for
uses that rarely came.

- The Apothecary saves half a casualty's worth for the turns left. A
  player knocked out on the pitch plays on, so he is worth the rest of the
  drive and half the turns after it, and one knocked into the crowd only
  the half after the drive. It is kept for a likely casualty among
  costlier team-mates.
- A potion's outcomes come from the engine's own table: the share that
  brings a player back, the share that harms him, and for a Superior
  Magic Potion a boost worth `potionBoost` of him. A Street Bowl potion
  is kept from a knocked-out lineman when stars could need it later,
  unless the team holds more than one.
- The Sawbones and a Bribe weigh the roll that fails against what they
  save. A Bribe also saves the turnover.
- You Dope! gives the stat whose ball-handling and tackling rating gain
  beats the chance he collapses at a drive's end. Intensive Training picks
  the skill the same way. Hangover, the Team Captain and Iron Man go to
  the player worth most. Knuckle Dusters go to the hardest hitter.
- Grudge Match is used when this Foul's chance of a double, times the
  send-off and turnover it would cost, beats keeping it for a costlier
  fouler. Sports Espionage is kept late in the first half for the second.
  The Banana Skin and the wizards wait for their carrier while a better
  moment is likely, and the wizards' Fireball competes with Zap.
- An interception goes to the player with the best chance times the ball's
  worth, plus a touchdown share when he could score from there.
- Foul assists are priced by the foul's own odds. Each assist adds an
  injury roll, and a double on it sends the fouler off, so a costly
  fouler takes fewer.
- A thrown Swoop player's facing is priced by the engine's Throw-in
  Template and D6 distance.

A planner screen on 4 December, against the coach before this change,
over 3,808 games in the four game types took +0.12 points share, −0.03 to
+0.25. No lab team holds an Apothecary unless the run passes
`--apothecary`. With both teams given one, 480 paired Sevens games took
+0.62 points share, +0.21 to +1.25, against the coach that always used
it. It kept the Apothecary 2.3 times per 100 team-matches.

The measures, prayers and wizards took +0.30 points share, −0.34 to
+0.92, in a planner screen of 3,816 games with the measured rates, all of
it in Sevens, +1.20. The lab grants Desperate Measures only with
`--desperate-measures` in Sevens, and no lab team holds prayers.

The choices inside actions took −0.03, −0.56 to +0.50, over 3,824 games.
They change almost no choice. Their games differ mostly because the
heuristic fallback they replace broke ties at random, so later random
picks shift.

Razzle-Dazzle lets one player take two Actions, the second neither
repeating the first nor adding a second Move. The coach declares it when
that player's best allowed second Action, priced on the board the first
leaves, beats keeping the measure for a hit on their carrier. After the
first Action the coach declares the second like any other, or ends the
activation. Hard against Hard in Sevens over 312 games on 5 December it
took +4.97 points share, +1.60 to +8.49, and +5.15 net of luck, with 4.2
declarations per 100 team-matches.

Those 4.2 came only when Hard's shortlist held one plan and the planner
chose. Since 9 December Hard and Legend ask the planner's Razzle-Dazzle
test about the plan their search picks, so they declare it as often as
the planner does. Hard against Hard in Sevens over 312 games it took
+1.60 points share, −0.32 to +3.85, and +1.22 net of luck, −0.72 to
+3.19. Declarations rose from 5.8 to 52.2 per 100 team-matches.

Since 10 December the search weighs the variant itself. While the team
holds the card, the last of the search's options goes to the Razzle-Dazzle
variant of the shortlisted plan whose two Actions the planner prices
highest. The playouts score it like any other option. They stop at the
hand-over and cannot see a later use of the card, so the variant pays what
the planner's test gives for keeping it, in touchdowns. The search's pick
is declared as it is. Hard against Hard in Sevens over 312 games on 10
December it took +1.15 points share, −2.80 to +4.77, and +0.07 net of
luck, −3.46 to +3.32. Declarations fell from 47.4 to 17.0 per 100
team-matches, and Hard's time per game stayed at 20 seconds.

The three parts together, Hard against Hard over 1,240 games in the four
game types on 4 December, took −0.24 points share, −1.77 to +1.33, and
+1.15 net of luck, −0.18 to +2.48. No game type moved wholly below zero.
They shipped by the owner's rule for changes that replace fixed rules at
no measured cost.

### The last turns of a half

`lastTurns.ts` plays the last two turns of a half when our carrier cannot
reach the end zone himself. On the last turn that means no route into the
end zone at all. With one turn left it means no route at `safeScore` or
better into the range he could score from next turn. A team-mate who can
still move, prone ones included, may then run for the end zone on any
route, Rushes and Dodges priced, instead of only routes at `safeMove` or
better.

- On the last turn he runs into the end zone, and the carrier throws to him
  from any square the pass pricing already uses, up to Long Bomb range. A
  failed roll on his way costs `lastTurnover`, 0.25 by default, of the usual
  turnover cost, plus our player down and the pass a team-mate already in
  the end zone could have had. A failed pass costs the ball only as the final
  scoring run does, when the opponent can collect it and reply.
- With one turn left he stops in or next to the end zone, off the sideline,
  for next turn's pass, even when the carrier has already acted this turn.
  That pass is priced from the square the carrier reaches next turn by
  walking his Movement straight at the receiver. The square is worth
  `lastSetup`, 0.5 by default, of the touchdown times the chance of that
  pass, and a failed roll pays the usual turnover cost.

A receiver counts only for what he adds over the team-mates already in
place, so a second one does not run once one is there.

A Hail Mary Pass is priced only on the last turn, when the carrier cannot
score and the receiver stands in the end zone beyond the range ruler from
every square the carrier could reach. The candidate list offers one to
each team-mate the ruler cannot reach. The throw is never accurate and
cannot be intercepted, so its price is the chance it is not fumbled, which
is a PA 2+ test at Long Bomb modifiers, times the chance three scatters bring
the ball back to his square without leaving the pitch, about 1 in 21, times
his catch. With turns left the coach keeps the ball.

On the [pass probe](../../scripts/coach/pass-probe/README.md)'s 640 Sevens
matches from seed 102400, against the coach before the change on the same
host, 56 matches played differently. Team touchdowns went from 1,368 to
1,374 over 1,280 team-matches. Last turns where only a hand-off or a pass
could score went from 121 to 120, and the coach tried one in 103 of them,
against 104: it already tried 86%. Where a receiver could run in on the last
turn, a hand-off or a pass to a team-mate who runs in after the catch was
worth more every time, so the change plays mostly on the turn before. No
Hail Mary Pass was thrown. Only the Elven Union Thrower has the skill, and
none of his receivers stood in the end zone beyond the ruler. Over 128
Deathbowl matches, 10 played differently, and transfer-only last turns went
from 14 to 17, with one tried in 7 of them, against 6.

Paired lab runs against the coach before the change, 5,376 games per game
type on fresh seeds, gained 0.03 points pooled over Sevens, Street, Gutter
and Beach Bowl, with an interval of −0.03 to +0.08. Street Bowl gained 0.09,
+0.01 to +0.19. Sevens and Gutter Bowl moved −0.01 and Beach Bowl +0.03,
each inside its interval. No roster's interval lies wholly below zero.

### Losses late in the match

Losing one of our players costs what he would still have played this
match. `lossScale` in `playerWorth.ts` scales the injury cost
(`injuryRiskValue`) and the sending-off cost of a Foul. At `lossClock` 1 a
loss costs its full price in the first turn, about half by half-time and a
twelfth in the last turn. In a league the lasting part of an injury,
`seasonInjury − 1` times the price, does not shrink. The count of turns left
is the team's own turn counter, which resets at half-time.

Spare players change the price too. Each player we have over the opponent
makes a loss cheaper by a factor of `e^−spareLoss`, and each one short of a
full pitch makes it dearer by the same factor. `spareLoss` is 0.15.

Blocks, Blitzes and a Foul's approach price the chance that our own player
is hurt, from a failed Dodge or Rush or from going down in the block, with
the same `injuryRiskValue`. A team-mate throw prices the thrown player the
same way.

An opponent's casualty keeps its full worth. `hitClock`, 0 by default, can
make it shrink on the same scale. A first attempt shrank both sides and lost
2.5 points in a Hard pilot, most in Gutter Bowl, where hurting opponents
early wins games.

So a costly fouler stays out of a first-half Foul and takes it on the last
turns. A star dodges into a block late but steps away early. The last Goblin
runner is not thrown at half-time.

A paired Hard lab against the coach before the change, 1,248 games over the
four game types at four samples, took +0.28 points share, −1.68 to +2.32,
and +0.87 net of luck. Gutter Bowl and Street Bowl gained 1.4 and 1.6,
Sevens moved −0.2 and Beach Bowl −1.8, each inside its interval. Sevens
fouled 66 times in the second half per 100 team-matches, against 35, and
29 times in the last two turns, against 11.

After the Throw Team-mate change merged, a planner screen of the two
together over 3,840 games took −0.01, −1.03 to +0.98, and +0.14 net of
luck, with no game type wholly below zero. Team-mate throws in the second
half went from 1.5 to 3.6 per 100 team-matches.

### What a Foul trades

`foulActivations.ts` prices a Foul by the two players it trades.

- The target leaves the pitch on a Knock-out or worse. That gains its share
  of their ball handling (`scorerOut`), its Strength (`targetStrength`) and,
  while we hold the ball, its share of the players who could reach our
  carrier (`stopperDown`). These are the terms a block on a standing player
  uses, through `threatValue` in `blockActivations.ts`.
- A Beach Bowl 10+ is a Serious Knock-out, not a Casualty. It is priced
  between a Knock-out and a Casualty by its chance to stay out at the next
  kick-off: back on 5+ against 3+ for a Knock-out.
- The referee's sending-off costs `sentOff` times the square of the fouler's
  value over a lineman's.
- Sand in the Face stops half of Beach Bowl Fouls and knocks the fouler
  down. That costs `ownDown` times the fouler's value over a lineman's, plus
  the fouler's armour roll times `injuryRiskValue`, as a fall would.

So a 15,000 Snotling or Gnoblar fouls on the beach when it has nothing
better to do. A Night Goblin or a Union Lineman ends the turn.

### Stalling with the lead

With the lead and one or two turns left, a carrier who can score this turn
weighs three choices in `stallPlans.ts`: score now, park on another square
and score later, or keep the ball where he stands without acting.

- A touchdown now leaves the opponent the turns they have after this one. It
  costs `stopScore` times a touchdown times the chance their fastest runner
  covers a kick-off drive in those turns. The drive is the pitch less
  `kickDepth`, and the chance counts the Rushes he would need.
- A park pays the dice on the way, as a failed scoring run does. If the
  engine has flagged him as Stalling, because he began his activation able to
  score without dice, the crowd may hit him when it ends: a D6 at or above the
  turn number, or a Gutter Bowl bottle on a 2+, with Steady Footing's 6 to
  stay up and a bottle's Injury roll priced. A hit costs the turnover, our
  player down and the ball.
- On the parking square he risks the opponent's turn: a marker's block or one
  blitzer who can reach him, as a punt's catcher does. Then he must still
  reach the end zone in the turns left, Rushes priced, and the opponent gets
  one turn less to reply.
- Keeping the ball without acting prices his own square the same way, with no
  dice and no crowd, since a turn that ends before he acts is not Stalling.

The best of the three wins, and a tie goes to scoring now. Parking squares
that price the same go to the one farthest from the opponents and the
sideline. Until 4 December the coach parked only on squares reached with no
dice, out of every opponent's reach and outside Gutter Bowl, valued a park at
half a touchdown and never weighed scoring now or the crowd. One use of that
old rule is left: a Fumblerooski drop charges its new holder the crowd's roll
only when the old rule would have parked him.

The throwing squares and the stall pricing went through the lab on 4 and 5
December, against main b2137b3db:

- The planner screens took +0.04 points share, −0.24 to +0.31, for the
  throwing squares and −0.01, −0.04 to +0.00, for stalling.
- The Hard pilot played 10 pairs per game type at 4 samples, 304 scored
  games. It took −0.16, −1.97 to +1.64, or +1.36 net of luck. By game type it
  was Sevens +0.00, Street Bowl −1.25, −3.12 to +0.00, Gutter Bowl +1.39 and
  Beach Bowl −0.62. No game type and no team-feature bucket lay wholly below
  zero. Sevens and Gutter Bowl each lost one pair to an engine finding.
- The new choices are rare. Over 320 team-matches a side the coach threw one
  pass after a move under 70%, parked 5 times against frozen main's 9, and
  the crowd never rolled.

A change that only removes fixed rules ships on its Hard pilot (owner, 4
December), so this one skipped the full run. It costs no time: 401 ms per
decision at Hard against main's 417.

### Punt

`puntActivations.ts` prices a Punt with the engine's dice. The Throw-in
Template sends the ball straight on or one square to either side, a third of
the time each, for one to six squares. The punter may walk first, to any
square he reaches without a re-roll, with the walk's dice priced, and the
coach prices all four facings from each of those squares. A ball that leaves the
pitch is a Turnover. A standing player under the ball must catch it, at the
usual −1 for a ball off the template: an opponent who catches it ends the
turn, and a team-mate who catches it may still run in if he has not acted.
A ball on the ground may be picked up by a team-mate who has not acted,
priced by his route, his pick-up roll and the run to the end zone after it.
A ball left on the ground costs the whole ball if an opponent can reach it
next turn, and the price of a later pick-up if none can. The price leaves out
bounces. The engine also ends the turn when a bounce puts the ball in an
opponent's hands or in the crowd, and the coach does not count that.

On the coach's last turn of a half, while the opponent still has a turn,
holding the ball is not free. If an opponent could reach the carrier and
carry the ball to his end zone, the coach counts the chance the carrier is
knocked down, from the markers' block dice and one blitz, times the ball. A
punt that puts the ball out of the opponent's reach saves that.

Before 29 November the coach never punted, 0 times in 1,281 offers. A ball
on the ground counted as lost unless a team-mate could reach it, and then
as half lost, and the punter could not move first. Over 64 Sevens and 64
Street Bowl matches with a Dark Elf Runner, the best punt was positive in 2
of 90 offers, with a median of −28, against carrier moves worth 50 to 176.
A walk before the punt is planned only to a square where punting still
beats keeping the ball. A first version credited the punt with the walk's
own progress, and in one Street Bowl match the Runner declared a Punt,
walked to the sideline and kept the ball there.

On 29 November the change played 2,560 paired games against the coach
before it, on fresh seeds: 640 in each of Sevens, Street Bowl, Gutter Bowl
and Beach Bowl, every one with a Dark Elf or Ogre team. Points share moved by
exactly zero for both rosters in every game type. It punted once, in Sevens,
and that punt did not change the score: 1 punt in 768 Dark Elf team-matches,
or 1 in 256 for the build with a Runner, the only Dark Elf with Punt. In a
coverage run of 80 matches per game type it punted once in Gutter Bowl and
once in Beach Bowl. Decisions took no longer.

### Kick Team-mate

A team-mate launch carries its mode, a kick or a throw, as the engine does.
A player with both traits is offered both, and the coach prices each from
the engine's odds: Strong Arm and Bullseye help a kick as they help a throw.
A fumbled kick takes the kicked player off the pitch with an Injury Roll, and
it is a Turnover only when the kicked player held the ball, where a fumbled
throw drops the player beside the thrower to try to land.
No roster now fields a player with both traits.

The Ogre Runt Punter kicks rarely for that reason, not for want of a mode:
the coach priced his kicks before the mode existed. In 128 Ogre matches,
Sevens and Street Bowl, his kick was weighed 1,042 times and was worth
taking 17 times. An Ogre Blocker beside the same Gnoblar threw better in 6
of those, and another play, most often a run into the end zone, was better
in the other 11. Every launch the coach chose in those matches went to a
Blocker. In the 2,560 paired games above the Runt Punter kicked twice in 512
Ogre team-matches, and every Ogre game ended as it did under the coach
before the change.

### Jumps

The engine lets any player jump over an adjacent Prone or Stunned player,
and a player with Leap or Pogo over any adjacent square. He lands on the
square beyond it or on either square beside that one. The jump costs two
squares of movement, takes the Rushes it needs first, and is an Agility
test. Its modifier is −1 for each player marking the take-off square or
the landing square, whichever has more, and −1 more if a take-off marker
has Prehensile Tail. Leap cuts a modifier of −2 or worse by one. Pogo
ignores it, and Very Long Legs adds 1. A Team Re-roll can retry a failed
jump, and no skill re-roll applies. A failed jump is a Turnover: the player
falls in the landing square, or in the take-off square on a natural 1.

`jumps.ts` gives the route search a jump edge wherever the engine allows
one, priced with the engine's own jump target. A jump replaces the walk to
its landing square when its chance is higher, so scoring runs, pick-ups,
blitz approaches and repositioning can all use it. Routes count the
squares they use, because a jump covers two squares in one step. When
nobody is down and the player has neither Leap nor Pogo, the search adds
no jump edges.

The search ranks paths by their odds before skill re-rolls, and only the
path it keeps gets them. A jump has no skill re-roll, so on raw odds it
beat walks whose dodges Dodge would re-roll: a Wardancer between two
markers leapt at 67% where the two dodges, with Dodge, make 83%. When the
player holds a Dodge or Sure Feet re-roll and a kept route uses a jump,
`routesFor` also searches without jumps and keeps whichever route to that
square is likelier once each prices its own re-rolls. Walks are the ones
the search found before jumps existed, so a jump replaces one only when it
beats it after re-rolls. A route that mixes a jump with dodges is still
ranked on raw odds against other routes that use jumps.

The first version compared raw odds. Over 5,376 paired games it took
50.1% of the points against the coach before it, 49.7 to 50.4, and missed
the bar: the Wood Elves' points share fell 6.6 points, −12.5 to −1.2, and
Chaos Chosen and Dwarf intervals also lay below zero. The re-roll
comparison, over 5,376 paired games on fresh seeds, took 50.3%, a change
of +0.6 points with a 95% interval of −0.04 to +1.2. Wood Elves moved
+2.3, −0.4 to 5.5, Goblins +0.5, −1.0 to 2.1, Night Goblins +8.6, −1.6 to
19.5, and Snotlings +1.6, 0.0 to 4.7. Chaos Chosen, +1.6, 0.3 to 2.9, and
Old World Alliance, +3.1, 0.8 to 6.0, lay wholly above zero. The
Amazons were flagged at −2.3, −5.1 to −0.4. That change sat in 4 of the
32 Amazon blocks, and the other 28 did not move. A replication of 1,024
Amazon games on fresh seeds came out at +0.1, −0.6 to +0.8, so the flag
did not stand.

Focused paired studies on fresh seeds, for the jump rosters and the
rosters that fell below zero, came out at +0.1 points in Street Bowl,
−1.1 to +1.3, +1.0 in Gutter Bowl, −0.4 to +2.6, and −0.1 in Beach Bowl,
−1.4 to +1.2. Gutter and Beach Bowl ran against main after its obstacle
and pit fixes, with no engine findings. Pooled over all four game types
the change is +0.46 points, −0.05 to +0.96. Wood Elves gained 6.6 in
Gutter Bowl, 0.8 to 13.3, but lay wholly below zero in Beach Bowl, −5.5,
−10.2 to −1.2, with 13 of their 32 blocks down and 5 up. A replication
of 1,024 Wood Elf team-matches in Beach Bowl on fresh seeds came out at
+2.1, +0.4 to +3.9, so that flag did not stand either. The lab cannot play
Deathbowl. In a coverage run on main's seeds, teams there jump 6.3 times
per 100 team-matches, from none, led by Night Goblins at 45.

Teams now jump 20.4 times per 100 team-matches, down from 33.6 in the
first version: Wood Elves 81, Night Goblins 58, Goblins 41 and Snotlings 23. On the same 34,525 saved decisions a decision took 1.74 ms on average
instead of 1.40 ms, 25% slower and level with the first version, and the
95th percentile rose from 3.1 ms to 4.0 ms.

Players without Leap or Pogo made 388 plain jumps in the first version's
lab. The planner's target matched the engine's in every one, and 236
first rolls succeeded against 233.8 expected. Carriers made 90 of them on
the last turn of a half, 56 at 4+ or worse, as a last chance to score.
Those are long shots taken late, not a pricing gap.

### Skills that change a re-roll or a dodge

Five skills change the dice the planner prices. Each now changes them the
way the engine does, through the engine's own rule:

- Loner: a team re-roll works only when the Loner roll succeeds, so a
  Loner 4+ player's team re-roll counts half. A dodge at 3+ with the team
  re-roll is 7/9 for him, not 8/9. This covers his routes, his passes and
  the team re-roll on a block against their carrier.
- Brawler: a Block, not a Blitz, prices the re-roll of a Both Down die.
  The coach takes it whenever it raises the value of the face he keeps,
  as it does Pro, so a Both Down beside a Push is re-rolled for a chance
  of a Pow. When the attacker would fall it still takes Brawler before a
  team re-roll.
- Break Tackle: the first dodge of the activation gets the engine's bonus,
  +1 at ST 4 and +3 at ST 5 or more. A Deathroller leaving a tackle zone
  dodges on a 2+, not a 5+.
- Prehensile Tail: a dodge away from a square a tail marks needs one more.
- Safe Pass: a natural 1 on the final throw keeps the ball and costs no
  Turnover, so a pass no longer charges that sixth of its failures.

Paired runs against the coach before the change, on fresh seeds and
5,376 games per game type, came out at +0.20 points in Sevens, −0.20 to
+0.60, +0.33 in Street Bowl, −0.18 to +0.86, +0.37 in Gutter Bowl, −0.07
to +0.84, and +0.46 in Beach Bowl, +0.05 to +0.85. Pooled over the four
the change is +0.34 points, +0.12 to +0.57. Two rosters lay wholly below
zero, and neither flag stood on replication. Tomb Kings in Gutter Bowl,
−5.2, −9.8 to −0.9, came out at +1.0, −1.0 to +3.0, over 1,536
team-matches. Bretonians in Street Bowl, −2.3, −5.3 to −0.3, came out at
+0.3, −0.5 to +1.1, over 1,024. Black Orcs gained 11.7 in Gutter Bowl,
+3.7 to +19.3. In Sevens the coach turned the ball over 16,091 times
against 16,168, and blocked 36,639 times against 36,296.

### Setups

The coach builds each setup in three steps, in a few milliseconds:

1. **Assign.** `assignPlayers` in `src/game/setup/deployment.ts` finds the best
   seven players for a formation's squares. `slotFit.ts` scores a player on a
   square. A Big Guy or a slow player loses worth for every square behind the
   Line of Scrimmage, because they take the longest to reach the play. The
   deepest square goes to the best ball handler when receiving and to a quick
   tackler when kicking. When kicking, an expensive player with low armour also
   loses worth within two squares of the line, where the other team's first turn
   can reach. Strength, Block, Dodge and Stand Firm make a player less fragile. A person who loads a preset gets the same assignment.
2. **Move.** `tuneSetup.ts` moves players off the formation's squares while that
   gains worth: slow and strong players forward, Big Guys towards the centre
   when receiving, and kicking flankers off the touchline. The deepest player
   stays put, and every move must leave a legal setup. Only a fragile, expensive
   player moves back, and never more than two squares from the line.
3. **Choose.** `setupChoice.ts` picks from the formations that measured best:
   the Blitz line and the Press when kicking, and Balanced, the Wedge and the
   Full line when receiving.

Players a Swarming team adds go to the best legal squares by the same worth.

The rules, the short lists and the games behind them are in the
[setup study](../../scripts/coach/setup-study/README.md).

### Game plans and variety

Standard draws a game plan for each match: balanced, aerial, flank, grind or
bash. A plan adds a few points to the kinds of activation it favours, such as
passes and throws for aerial or blocks for bash. The flank plan also turns on
the wide runner. At each declaration Standard
may take any plan within 8 points of the best, where a touchdown is 100. The
closer plan is the likelier pick. A close call never puts an action whose
failure is a Turnover ahead of a safe best plan. The coach's own random stream
makes these picks, so the game's dice and replays are unchanged. Hard and
Legend search for the best play and draw no game plan.

## The lookahead

Hard and Legend run the planner, but check its next activation first. At each
new declaration the coach takes the planner's best few options. For each one
it clones the game, reseeds the dice so a playout cannot see the real ones,
plays out our turn and the opponent's reply with the planner, and scores the
end position with `evaluate` (see [the position score](#the-position-score)).
Every option meets the same dice, sample for
sample. The first two samples are a probe: when every rival scores exactly
what the planner's choice scores on both, the options end in the same place
and the search stops there. After the first round only the better half plays
on, and only the rivals in it that lead the planner's choice. When none leads,
the search ends there. The planner's choice stands unless a rival beats it.

Over 2,198 logged Hard searches in the four game types, played with the
full reply, the probe and the early end together saved 14% of playout time
and changed 91 choices, all back to the planner's. In a 320-game Hard pilot
at 4 samples with the cut on both sides, they took Hard's coach time from
29 to 24 seconds a game and scored −0.16 points share, −4.22 to +4.06, with
no game type wholly below zero.

Scoring at the end of our own turn lost to the plain planner, 3 won, 12 drawn,
9 lost in 24 games: it could not see what an exposed carrier would suffer.
The opponent's reply is what makes the lookahead pay.

### Choices inside an action

Block dice, re-rolls, push squares, follow-ups, reactions and the other
choices an action raises are searched the same way: the planner's answer
against up to three others, on the same dice. The planner's rules for them
are fixed, such as always taking a re-roll, and the playouts can tell when a
rule is wrong for the position.

A save cannot hold a command paused on a choice, so the coach forks the match
instead. Once asked, `HeadlessGame` keeps a save from the last quiet moment
between activations and every command played since. Replaying those on the
save reaches the same choice with the same dice already rolled, because the
engine is deterministic. The dice are reseeded after the replay, so a playout
never sees what is coming. A fork whose checksum differs from the live game's
is never searched, and the planner answers.

The fork found a bug the declaration search had lived with. The turn's spent
Team Re-roll and once-a-turn skill re-rolls were kept outside the game state,
so a playout, or a match resumed mid-turn, could spend them a second time.
They now live in the state as `turnUsage`.

Against Hard without it (main at 9f4baae, 8 samples), Hard with it won 178,
drew 99 and lost 123 of 400 mirrored games: 56.9% of the points, ±3.7 over
the seed pairs, and 1.04 touchdowns a game against 0.82. It turns the ball
over more, on 27.9% of turns against 24.2%: it keeps re-rolls the rule would
have spent, and the touchdowns pay for the turnovers.

It overrules the planner at about one choice in five. Over four matches it
most often declined a Team Re-roll on a failed Bone Head or similar roll (8
of 25 re-roll choices) and stayed put instead of following up (11 of 42).
In one match in headless Chromium with 7 workers, 35 choices inside actions
took 65 ms at the median and 283 ms at the slowest, against 174 ms for a
declaration.

| Level    | Options | Samples | Deadline | Measured over mirrored games                               |
| -------- | ------- | ------- | -------- | ---------------------------------------------------------- |
| Standard | none    | none    | none     | The planner, with a game plan and close-call variety       |
| Hard     | 10      | 8, cut  | 1.5 s    | Against Hard with 4 options and 24 samples: +4.46 [+2.91, +6.08] points share over 1,248 |
| Legend   | 10      | 24, cut | 4 s      | Against Legend with full replies, 4 options and 16 samples: +6.5 ± 3.0 points share over 320 |

Each doubling of the samples buys less. Hard with 2 samples beat the planner,
91 won, 55 drawn and 54 lost; four times the samples gained another 4.7
points, and twice that about 2.7, inside the noise. Six options with four
samples did no better than four options, 21 won, 20 drawn, 19 lost over 60
games: more playouts per option helped more than more options. A deadline
stops a search on a slow machine with fewer samples rather than keeping the
player waiting.

The whole climb, measured on 6 November: Hard as it now is played Hard as it
was at commit 32287fc, before the fitted position score, the re-roll count
fix and 8 samples. It won 174, drew 110 and lost 116 of 400 mirrored games,
57.3% of the points with ±3.7 over the seed pairs, and scored 1.00
touchdowns a game against 0.72.

The bench plays `hard` and `legend` without the deadline, so its games can be
repeated. The browser applies it.

### Cutting the playout at the hand-over

Since 6 December Hard's playouts stop when its turn passes to the opponent
(`SearchBudget.cutAtHandOver`). The board at that moment is scored with
`HAND_OVER_WEIGHTS` in `evaluationWeights.ts`: the 24 features of the
position score, refitted to predict the score the full playout would have
reached after the opponent's reply. A playout that ends in Hard's own turn,
by a touchdown or the end of a half, is scored on the same scale since
11 December, and since then Deathbowl cuts too, with weights of its own. The
reply was about two thirds of a playout, so the cut makes a search about three
times cheaper. Hard spent that on 24 samples instead of 8 until 27 December.

The weights came from 919,187 hand-over boards logged in 273 Hard games
across the four game types (`scripts/coach/value-net/`). A small network
trained on the same boards on an RTX 3090 predicted the target 6% better,
but chose no better: on 540 held-out declarations, a 32-sample full search
was matched by Hard at 8 samples 61.9% of the time, by the refitted cut at
24 samples 61.9%, and by the network's cut at 24 samples 58.5%. In the
policy lab, the cut at 12 samples against full replies at 4 scored
+0.24 points share pooled, −1.92 to +2.36, with Street Bowl +3.53, Sevens
+0.32, Gutter −1.44 and Beach −1.44, none wholly below zero. Legend kept
the full reply until 28 December.

### Judging the end of the turn by what happened next

Since 27 December the hand-over weights are fitted to what followed. The older
fits learnt from boards of whole games. This one compares the plays of one
position with each other, which is all the search asks of the score. Hard
played 160 games at 4 samples. At one declaration in eight, each of the
planner's ten best plays was made 16 times, and every one was played on by the
planner to half time. The fit is least squares on the differences inside a
position, over 196,662 such boards, with whole games held out. It explains
8.3% of the differences that followed, where the old weights explained 7.0%.
Most of the rest is dice.

The score has 13 new features, in `ballFight.ts`. They ask how likely our
carrier is to be knocked down next turn, whether he has the turns left to
score, who stands between a carrier and the end zone, and who gets to a loose
ball first. Who receives the next kick-off now counts in both halves, by the
part of the half that is left.

Hard also weighs 10 plays on 8 samples in place of 4 plays on 24, a sixth fewer
playouts. The longer list alone gained nothing sure: +0.45 ± 2.45 over 528
games. The two together played the Hard before them in the policy lab, 312 games in
each game type, net of dice luck:

| Game type | Points in a hundred, with 95% interval |
| --- | --- |
| All four | +4.46 [+2.91, +6.08] |
| Sevens | +2.34 [−0.71, +5.43] |
| Street Bowl | +2.92 [−0.51, +6.57] |
| Beach Bowl | +6.57 [+3.61, +9.57] |
| Gutter Bowl | +6.04 [+2.93, +9.25] |

It thinks for 0.93 times as long per game on one thread. Deathbowl was fitted
the same way the next day, on its own matches.

### Playing Deathbowl for points

A Deathbowl seat earns about 19 points a match, and only 2 to 4 of them come
from touchdowns. The rest is casualties, stuns, knock-outs and pick-ups. Until
28 December every plan was priced as in Sevens, where a touchdown is nearly all
that counts.

The plans now price the points themselves. `point` is what one point is worth,
0 outside Deathbowl. A block or a blitz earns the points its injury roll can
bring (`knockdownPoints`), a foul those of its own roll, and a pick-up its one.
Passes and hand-offs were priced too and it earned nothing, −0.42 ± 0.87 points
a match, so they are not. `GAME_TYPE_WEIGHTS.deathbowl` holds the prices. They
come from 2,800 planner matches in which two seats played every price moved one
way at random and two seats the other way. The points told which way to go: hurt
more, chase the ball and screen less. A second round of 1,900 matches found
nothing more.

Hard's end-of-turn score is fitted inside a position, as above: 145 matches,
1,220 positions, 49,380 boards, each played on by the planner for two more
rounds. The label is our points minus the average rival's, because each rival
passed is worth the same place. The old score looked at the leader only. Its
order of the plays agrees with what followed at 0.74, where the old one had 0.68.
The plays of one position differ by 0.6 points and one sample's dice by 1.4, so
both the number of plays and the number of samples count. With the measured
spread, 8 plays on 12 samples came out ahead of 4 on 24 for the same playouts.
The game takes 10 samples, because 12 made the wait a quarter longer.

Against main at 1eb83d068, two seats each, every seed played twice with the seats
swapped, 95% intervals:

| Level | Matches | Points a match | More points | Better place | Share of wins |
| --- | --- | --- | --- | --- | --- |
| Standard | 240 | 24.7 against 18.8 | +5.9 ± 1.1 | 0.70 ± 0.13 | 71% |
| Hard | 72 | 28.0 against 24.0 | +4.0 ± 2.1 | 0.36 ± 0.23 | 58% |

On three worker threads with the 1.5 second limit, a choice at Hard takes 0.34 s
against 0.31 s, and a turn 5.7 s against 4.6 s, because it makes about 14% more
choices in a turn.

### Legend

Legend is Hard with three times the samples and 4 seconds in place of 1.5. Until
28 December it played full replies, 4 plays on 16 samples, and judged the board
with the position score below. Hard had caught up with it: +0.8 ± 3.1 points in
a hundred for Hard over 400 games, in 22% of the thinking time. With Hard's cut
and score it is ahead of its old self in every game type, clearly so in Sevens
and Street Bowl, and thinks 0.41 times as long:

| Game type | Points in a hundred, 320 games |
| --- | --- |
| All four | +6.5 ± 3.0 |
| Sevens | +5.4 ± 4.5 |
| Street Bowl | +7.9 ± 5.4 |
| Beach Bowl | +4.5 ± 5.8 |
| Gutter Bowl | +8.1 ± 8.2 |

In the browser the wait stays as it was, because the time limit and thinking
ahead already hid most of the difference: 4.8 s a turn against 4.5 s on 2 cores,
and 3.5 s against 3.4 s on 8, from one match each.

It is not clearly stronger than Hard. Hard with 24 samples against Hard with 8
came out at +0.4 ± 2.7 over 480 games. More samples, more games to fit on and
more facts about the board have all stopped paying. The fit agrees with the true
order of the plays at 0.65, and at 0.65 with 99 facts in place of the 43 it has.

In Deathbowl, two seats of each over 22 matches on 11 seeds, with three worker
threads and the time limit on, it scored 27.4 points a match against 24.6:
+2.9 ± 3.1 points and 0.09 ± 0.29 of a place. That is not worse, and not yet
proven better.

### Sharing the search over workers

In the browser the search runs on the page and shares its playouts over a
pool of Web Workers, one for each core but the page's, up to eight
(`workerSearchCoach.ts` and `searchWorker.ts`). Each worker gets plays of its
own, because the samples of one play share the steps before the first die, and
scores them on a copy of the match. With fewer plays than workers the samples
are dealt in turn instead: split plays would lose more whole samples when the
time runs out. A playout depends
on nothing but its candidate and its seed, so the pool chooses exactly what
one thread would. A worker that crashes or overruns scores nothing, and with
nothing scored the planner's plan stands, so a match cannot hang on it.

A search's time in headless Chromium on a Mac whose page saw 8 cores,
median and slowest over 17 declarations of one match:

| Samples per option | 1 worker       | 4 workers      | 8 workers      |
| ------------------ | -------------- | -------------- | -------------- |
| 2                  | 245 ms, 766 ms | 89 ms, 315 ms  | 67 ms, 254 ms  |
| 8                  | 820 ms, 1.6 s  | 259 ms, 608 ms | 247 ms, 623 ms |
| 16                 | 1.6 s, 3.3 s   | 507 ms, 915 ms | 350 ms, 882 ms |

### The position score

`evaluate` gives the touchdowns a team is likely to finish ahead by: the
score so far plus a weighted sum of 22 features of the board. The hand-over
score above uses more. They cover
who holds the ball, how far it is from the end zone, whether the carrier
can reach it next turn, the marks and cage corners around it, who is on
their feet and out of the game, and the team re-rolls left. The weights in
`evaluationWeights.ts` are a ridge regression on positions from planner
self-play, each read at the start of a team turn against the touchdowns
that side went on to score or concede.

It replaced a score whose weights were set by hand. On held-out games the
hand-set score explained 4.5% of the variance in the touchdowns still to
come, and the first fit 8.8%. Of two positions from one game that went on
differently, the fit ranked the better one higher 62.8% of the time, the
hand-set score 60.2%. Hard with the fit won 239, drew 181 and lost 180
against Hard with the hand-set score over 600 mirrored games: 54.9% of the
points, ±3.0 at 95% over seed pairs, and 0.12 more touchdowns a game.

With the re-roll fix and a refit on 4,200 new games, Hard won 448, drew 330
and lost 422 against the Hard before both, which had the hand-set score and
counted the re-rolls bought. That is 51.1% of the points, ±2.0, over 1200
games from seeds 1001 and 2001, with 0.06 more touchdowns a game and
turnovers down from 24.8% of turns to 22.9%. The gain is about a point,
inside the noise. These games tested the refit, not the first fit, so they
say nothing about its 54.9%.

The score is linear, so it misses what depends on two things at once. It
values a loose ball beside our player at the start of our turn below the
opponent holding the ball far from their end zone.

To refit it, after changing the planner or the features:

```bash
for i in $(seq 0 13); do
  pnpm exec tsx scripts/coach/positions.ts $((200000 + i * 1000)) 300 > positions-$i.jsonl &
done; wait
pnpm exec tsx scripts/coach/fit-evaluation.ts positions-*.jsonl > weights.ts
```

That is 4,200 games, about ten minutes on 14 cores. The fit prints how it
and the committed weights do on held-out games. Keep the new weights only if
they rank positions better, then bench Hard against a frozen copy of main.

### The position score on the plus

This is the score at the start of a turn. No level judges its playouts with it since
28 December. Deathbowl uses the two-team weights, with the points gap to the leader at
0.1 and centre control at 0.03, both set by hand. A fit from four-seat
self-play predicts better and plays no better, so it did not ship.

The fit read 127,872 turn-start boards from 1,998 four-seat planner games,
seeds 300000 to 303499. Each board is labelled with that seat's final
points minus the mean rival points, over 10. On held-out games the fit
explained 15.7% of the variance. The hand-set weights did worse than
guessing the mean, at −53.5%. It ranked 60.7% of position pairs right,
against 51.0%. Over 400 matches on seeds 900000 to 900399, Hard with the
fit placed 2.449 on average and Hard with the hand-set weights 2.454.
That is a gain of 0.005 places, −0.12 to 0.13 at 95%. Points were 19.4 a
seat on both sides and touchdowns 0.18.

Hard ends a playout when the turn comes back to its seat, so on four
seats the score is read after three rival turns. The likely reason for
the flat result is that a better guess at the final points rarely changes
which of four activations scores best from there. The next levers are a score per ball and per rival carrier, positions
sampled from Hard self-play, or a plan per ball.

To refit and bench it:

```bash
for i in 0 1 2 3; do
  pnpm exec tsx scripts/coach/positions.ts $((300000 + i * 1000)) 500 deathbowl > positions-$i.jsonl &
done; wait
pnpm exec tsx scripts/coach/fit-evaluation.ts --deathbowl positions-*.jsonl > src/simulation/ai/evaluationWeights.deathbowl.ts
pnpm exec tsx scripts/coach/four-seat-bench.ts --games 400 --seed 900400 --coach hard-fitted --fitted src/simulation/ai/evaluationWeights.deathbowl.ts --vs hard-hand-set
```

With `--paired` every seed is played twice with the seats swapped, and the
bench stops once the place gain is clear, on the
[quick test's rule](../../scripts/coach/quick-test/README.md#what-stopping-early-costs).
Add `--play-all` when you will merge the result with other parts.

`hard-fitted` is Hard with the weights in the `--fitted` file, and
`hard-hand-set` is Hard with the hand-set Deathbowl weights, frozen. Bench
on seeds the fit has not seen, and give `evaluationWeightsFor("deathbowl")`
the new file only if the gain's interval is above zero. A four-seat Hard
match takes about 20 minutes a worker, because each decision has a 1.5
second deadline. Results from several runs merge into one summary when
their files are passed as arguments, with the same `--coach` and `--vs`.

### Looking wider pays, looking further does not

Hard checks one activation and lets the planner play the rest of the turn.
Two ways to spend four times its search, each over mirrored games against
Hard as it was:

| Spent on                                          | Games | Points share | TD a game |
| ------------------------------------------------- | ----- | ------------ | --------- |
| 8 samples per option, not 2                       | 400   | 54.7% ±3.8   | +0.16     |
| The planner's best 3 answers after the activation | 200   | 43.8% ±5.4   | −0.18     |

The answers were tried where our next declaration came up, each picked on
one roll of the dice and scored on another. A first try that picked and
scored on the same dice lost too: 69 won, 54 drawn and 77 lost over 200
games, 48.0% of the points, with more turnovers, because it chose the
answer that happened to come off. The likely reason both lost: an answer
picked on one roll is often worse than the one the planner would play, so
the option it follows looks worse than it is.

## No odds on the screen

The coach works out how likely things are, internally. A coach never sees
a percentage. The coach's notes, written to sim recordings, name what it
did and the rolls it needed, such as "moves the ball carrier (Dodge: 3+)".
`__tests__/unit/noOdds.test.tsx` plays a planner match and fails if a note
holds anything but a roll target.

## In the browser

`src/network/ComputerMatch.ts` reuses the online match's wiring. The board
drives the engine through `NetworkedGameService`, so every human action
becomes a protocol command that a `HeadlessGame` runs on the one local
engine. The computer reads that engine, picks its commands, and runs them
through the same `HeadlessGame`, paced so a person can follow each step: 150 ms
between actions and 450 ms to read the dice.

Hard and Legend think ahead (`src/network/thinkAhead.ts`). Once the coach has
chosen an action it plays it on a copy of the match, dice included, and works
out its next choice there while the board still shows the last one. Before it
uses a choice it checks that the board matches the copy by checksum, and thinks
again if it does not. The choices are the ones it would have made one at a
time; `thinkAhead.test.ts` compares both. Only the first choice of a turn, and
any choice after the other coach answers a question, is left to make while the
board waits.

The HUD already hides controls from the coach who may not act, so the human
cannot move the computer's players or answer its decisions. The opening
runs locally: the intro, the weather and the coin toss. A toss the
computer wins, it receives.

A match against the computer autosaves from the coin toss on, in the same
single slot as a local match, so starting one replaces the other. Resume it
from the main menu, or by reloading its page. League progression is off for
a friendly against the computer, and on for a league or cup game.

## Leagues and cups

The Computer teams tab in Teams provides Bonehead Podcast's Season 3
Sevens starting builds, with names, kits, roster previews, and source links.
Second Helpings is the Halfling Best stuff roster with its spare 130,000
spent on a team re-roll and a fifth Hopeful, so one Halfling build uses the
whole 600,000. The bundled catalogue has 83 recipes across 30 rosters. GW
rules permit 82; the NAF rulings also permit the Snotling Max snots build. Prices and legality
come from the game's current purchasing and draft rules.

`src/data/computerTeamCatalogue.ts` stores frozen recipes. They have no team or
player ids, match record, injuries, or advancement mode, and browsing them writes
nothing to a user's library. `createComputerTeamFromTemplate` purchases a fresh
600,000 draft from a recipe, creates fresh player ids, and chooses its Veteran.
Friendlies use an unsaved copy with progression off.

The competition creation boundary accepts `computerTemplateId` choices and
creates separate teams in the organizer's library. Each copy takes the
competition profile's advancement mode, or Advanced League without a profile.
Its `computerTemplateId` survives local and cloud persistence. Results, injuries,
purchases, and skills belong to that copy. Choosing the same recipe in a second
league starts again with rookies and fresh ids. Computer-team copies appear
under Competition teams in the Computer teams tab; they are excluded from the
human-team selectors.

To start a solo season, select your team, then choose **Fill league with
computer teams**. The default is 16 teams, giving your team 15 different
opponents. The size selector also offers 8 teams for 7 matches each and
32 teams for 31 matches each. Every pair meets once.

Filling keeps the teams you selected and the computer teams you already
added. New teams get unique names and the least-used roster types, so every
available roster appears before another type repeats. You can change each
computer team's roster and build, or remove it before generating the league. With no
human team selected, filling creates a league controlled entirely by the
computer.

On the competition page:

- A coach plays their own game against a computer team as a league or cup
  game, at the competition's difficulty. A drawn cup tie goes to Extra Time
  and Penalties, as any knockout game does.
- In a game between two computer teams, a coach can take over either side
  and play the computer with it.
- Or the computer simulates that game. `simulateFixture`
  (`src/competition/simulateFixture.ts`) plays the whole match headless with
  the planner on both sides, at full speed. A game takes about a second.
  It records the result, rolls both MVPs, awards SPP, and keeps every
  injury, so a simulated game counts the way a played one does. **Simulate
  round** plays one round's computer games; **Simulate all computer games**
  plays every one it can reach, which finishes a cup once the coach is out.

Between games the computer makes each of its teams' development choices
(`manageComputerTeam`): it takes required advancements and Skill Selection
awards, keeps drafted players it can afford, spends SPP, and hires Linemen
back up to seven when the Treasury allows. The page does this when it opens,
which covers a game a person just played against one of its teams.

Only the organizer's browser holds the computer's teams. In a hosted
competition another coach can play a computer team, but that team's injuries
and SPP from the game are not kept, and only the organizer can simulate.

## Measuring it

`pnpm sim bench` plays mirrored pairs of matches and also runs the
coaching puzzles (see [Simulations](../SIMULATION.md)). `--weights` loads
a weight set for the planner under test, which is how `pnpm sim tune` tries
candidates.

Every match runner counts the same things through
`src/simulation/telemetry.ts`: each action offered and declared, skill
triggers, re-rolls by source, Rushes, Dodges, passes, hand-offs,
interceptions, pick-ups, touchdowns and casualties. The
[coverage command](../../scripts/coach/action-coverage/README.md) plays the
planner over every roster of a game type and reports the actions and skills
each roster holds but never uses.

The [disagreement miner](../../scripts/coach/disagreements/README.md) looks
for what the planner misses. It samples boards from planner matches, plays
the planner's top ten options out 64 times each, and keeps the boards where
the best rival beats the planner's choice on 64 fresh seeds by more than
twice its noise. Its report groups those boards by pattern, so the largest
groups name the next factor to price.

### The ship rule

A coach change is judged with paired lab games against the coach without
it, in Sevens, Street, Gutter and Beach Bowl, and scored by
[`score.py`](../../scripts/coach/policy-study/README.md#score-a-lab-by-the-ship-rule)
net of dice luck. The coach is one algorithm that reads stats, skills and rules, so the rule
slices the games by team features, never by team name:

1. Pooled over the game types, the change in points share is not below
   zero.
2. No game type's interval lies wholly below zero.
3. Each team is put in buckets by its mean MA, ST and AV, its share of
   players with Dodge and with Stunty, its big guys and whether it has a
   passer. A bucket with at least 60 team-matches whose interval lies wholly
   below zero is flagged and replicated once, on fresh seeds, with the
   rosters in it. The flag blocks only if the replication is wholly below
   zero too.

Since 10 December 2026 the rule reads the net-of-luck line, and
`score.py` prints the plain line beside it. It takes each game's dice luck
off its result: every roll's chance is known before it lands, so successes
minus chance average zero for any coach. Since 24 December 2026 each roll
has its own worth, priced from its moment in the match by the trees in
`scripts/coach/roll-worth/`, and a lab takes 1.68 times fewer games for the
same error. A lab whose own games trained the trees is refused. An older
report is judged with one weight per roll type, from `luck-weights.json`,
which saves 1.27 times.

A lab also stops once the sign of its full run is clear. It plays its pairs
in a fixed hash order and looks every 5 pairs of each game type. It stops
when the chance that the full run ends at or above zero passes 95% or falls
under 5%, and the verdict reads the pairs played. Replayed on the six full
Hard runs of 9 and 10 December, it stopped four of them after 13% to 90% of
their games and changed no verdict.

Roster intervals are still printed as a diagnostic. They no longer block a
change. Over the Sevens and Street labs of the Hard hand-off on 2 December
2026, 9 of 64 roster intervals lay wholly below zero and 9 wholly above,
and seven Sevens rosters had a single pair of games. Pooled over both, the
same labs flag no bucket. Street Bowl alone flags one, mean MA 5.5 to 6.1.

### Against each roster's standard

`pnpm sim bench --standards` judges the planner against a standard for each
roster: two touchdowns a game on average, shared out by each race's real
scoring rate and counted in SPP. Brawlin' Brutes casualties count too, at 3
SPP each (see
[Simulations](../SIMULATION.md#judge-each-roster-against-its-standard)). Over
1200 games against the heuristic from seed 1:

|                                 | The planner in #92         | Now                          |
| ------------------------------- | -------------------------- | ---------------------------- |
| Result                          | 995 won, 196 drawn, 9 lost | 1029 won, 157 drawn, 14 lost |
| Touchdowns a game, over rosters | 1.51                       | 1.60                         |
| Blocks a game                   | 11.2                       | 13.6                         |
| Casualties a game               | 0.61                       | 0.67                         |
| Share of the standards          | 0.773                      | 0.825                        |
| Rosters at their standard       | 5 of 30                    | 3 of 30                      |
| Turnovers per turn              | 24.0%                      | 24.6%                        |

Against the planner from #92 it won 382, drew 293 and lost 325 over 1000
mirrored games, 52.8% of the points, within the noise of an even match. The
puzzles did not change.

Ogres, Khorne and Dark Elves meet their standard. Lizardmen and Underworld
Denizens sit at it, so the count moves between seed sets. Snotlings are
furthest, at 0.41 of their aim. A share moves by about 0.015 between seed
sets over 1200 games, so smaller changes are noise.

These changed the share by less than that, or cost more than they gained,
and were taken out again:

| Idea                                                     | Share of the standards                           |
| -------------------------------------------------------- | ------------------------------------------------ |
| Doubling progress for every team, not by team speed      | 0.798 against 0.809                              |
| A casualty worth 80 points, not 40                       | 0.805 against 0.809                              |
| Pick-ups only at 60% or better                           | 0.819 against 0.809                              |
| Safe moves at 85%, not 92%                               | 0.797 against 0.809                              |
| Scoring runs from 55%, not 70%                           | 0.806 against 0.809                              |
| A bonus for knocking down a player marking our carrier   | 0.803 against 0.809                              |
| Scoring passes before the carrier moves, from 50%        | 0.810 against 0.809, with 0.002 passes a game    |
| Half the weight on threats to the carrier and on corners | 0.844 against 0.809, but cage-up fell to 0 of 50 |
| A sure block at 70%, not 80%                             | 0.823 against 0.825                              |
| Scoring at once when ahead, not waiting to score last    | 0.845 against 0.844, the same games              |
| Hurrying the ball as if a half had 2 or 3 turns left     | 0.849 and 0.843 against 0.844                    |

The last two were measured with the halved carrier weights in place.

Hard overrules the planner's first choice at about a third of declarations,
most often a sure block in favour of the Blitz, a scoring run in favour of a
block first, and one pick-up for another. Three ordering rules drawn from
that did no better against the planner from #92 over 1000 games, against
52.8% for the planner as it is:

| Rule                                                                 | Points share |
| -------------------------------------------------------------------- | ------------ |
| With a touchdown to take, blocks that keep the attacker up 97% first | 52.6%        |
| Those blocks first on every turn                                     | 53.1%        |
| Within a tier, rank by value over the turnover it risks              | 51.0%        |

Ideas that lost or changed nothing over 800 to 1000 mirrored games were taken
out again, so they need new evidence to come back:

| Idea                                                                                                           | Result against the same planner without it        |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Fouling players on the ground                                                                                  | 255 won, 253 drawn, 292 lost                      |
| Taking pick-ups later in the turn                                                                              | 68 won, 59 drawn, 73 lost                         |
| The quickest player picks up the ball                                                                          | 275 won, 237 drawn, 288 lost                      |
| Four together: closing open runs, sideline push odds, earlier carrier blocks, re-rolling a Push on the carrier | 347 won, 307 drawn, 346 lost, with more turnovers |
