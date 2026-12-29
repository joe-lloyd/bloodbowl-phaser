# Porting the engine to Rust

The TypeScript engine is the specification. A port is right when a recorded match replays with the same state, events and legal actions after every command. Translate what the code does, not what the rulebook says. Keep bugs.

## Shape

- `src/game/<folder>/FooBar.ts` becomes `crates/domain/src/<folder>/foo_bar.rs`. `src/services/gameService/x.ts` becomes `service/x.rs`. Skill rules live in `skills/rules/`. Keep one Rust file per TypeScript file, except tiny ones that belong together.
- Classes dissolve into free functions in the file's module. `ballManager.attemptPickup(player, square)` becomes `managers::ball_manager::attempt_pickup(m, player, square)`.
- An operation class becomes a struct with its constructor arguments and a function: `pub struct Pass { .. }` and `pub fn pass(m: &mut Match, op: Pass) -> Flow`. `flowManager.add(new PassOperation(a))` becomes `m.add(move |m| pass(m, op))?`.
- Function names are the TypeScript names in snake_case. Do not rename. Other files are being written at the same time and call yours by that rule.
- `gameService.foo(..)` calls go through the methods in `game.rs` (`m.finish_activation(id)?`). They exist because modules may not import each other in a circle. Import directions copy the TypeScript imports.

## Parameters

- `state`, `gameService`, `context`, `parts`, `eventBus`, `diceController`, `rng`, `seating` all become `m`.
- Changes the match, rolls dice, asks or emits: `m: &mut Match`, and players are `PlayerId`, teams `TeamId`. It returns `Flow<T>`.
- Only reads: `m: &Match` when it needs the state, and players are `&Player`. A list of players stays `&[&Player]`, because the coach passes boards that differ from the match. It returns a plain value.
- `activeRules()` is `m.format.rules`, `activeLayout()` is `m.format.layout`. A pure function that needs only those takes `&Format`.
- More than three parameters: a struct named after the function, `ScatterArgs`. Never a `bool` beside other parameters: use a two-word enum.
- `{x, y}` is `Square`. Squares off the pitch are fine, `i8` holds them. Do sums in `i32` or with `saturating_` methods.

## Waiting and order

- `await f()` is `f(m)?`. An engine function never waits.
- Drop every animation wait: `delay`, `diceShown`, `waitForDice`, `dice.landed`, `whenMomentsComplete`, `waitForBoard`, `presentBallFlight`, `whenEngineQuiet`, `waitAtMost`, `holdPitchExits`, `beat`. If the function also sends an event, keep the event.
- `flowManager.add(op)` is `m.add(..)?`. It runs at once when nothing is running, else it waits its turn. `add(op, true)` is `m.add_next`. `runToRest(op)` is `m.run_to_rest`. `clear()` is `m.clear_queue()`.
- `whenIdle().then(f)` and `whenSettled().then(f)` are `m.when_idle(f)`: `f` runs when the queue is empty. `void promise` that starts work is the same.
- When the caller goes on after `add`, check whether the order matters. The TypeScript operation runs up to its first `await` before `add` returns, and the rest runs after the caller finishes. Match the order of events and dice the TypeScript code produces.
- `decisions.request(question)` is `m.ask(Question::Reroll(..))?`, which gives an `Answer`. The engine stops there and later runs the whole command again from its start with the answer. So everything a command does must follow from the match and the answers.
- Work that waits for a later command cannot be a closure. Store what is needed as data in your state struct in `state/` (`m.blocks`, `m.flight`, `m.notes`), and continue from the command that answers it.
- `throw new Error(text)` is `return fault(text)` with the same text.
- `try/finally` that restores something: restore it on every path, `Halt::Unanswered` included.

## Events

- `eventBus.emit(GameEventNames.X, data)` is `m.emit(Event::X(..))?`. Send the same events in the same order with the same fields. An optional field that TypeScript leaves out is `None`.
- `PlayerStatusChanged` with a player: `m.emit_status(player)?`.
- `eventBus.on(..)` inside the engine: the listener goes into `service/observe.rs`, in the order the TypeScript engine subscribes.
- Texts for the log must match to the letter.

## House rules, checked by `cargo xtask house` and Clippy

No comments. No `as`, `[index]`, `unwrap`, `expect`, `panic!`, `unreachable!`, `todo!`, `println!`. No `_` arm on our own enums. At most 800 lines a file, 60 lines and 20 statements a function, 3 parameters, nesting 3, cyclomatic complexity 10, cognitive 12. No six repeated lines. No unused code. No `#[allow]`. `use` at the top, `crate::` paths. Boolean names start with is, has, can, does, may, should or was where a new name is yours to choose.

Useful pieces: `m.player(id)?`, `m.player_mut(id)?`, `m.find(id)`, `m.squad(team)`, `m.everyone()`, `m.opponents_of(team)`, `m.rivals_of(team)`, `m.teammates_of(id)`, `m.player_at(square)`, `m.frame(team)?`, `player.has(Skill::Block)`, `player.is(Status::Prone)`, `player.has_tackle_zone()`, `Table`, `m.roll_d6(..)`. Clone small things to end a borrow.

## Checking

old-mac must not build. From `rust/`: `foreman run check --threads 2 --memory 3 -- cargo check --package domain`. Use Clippy instead of check once your files compile: `cargo clippy --package domain -- --deny warnings`. Other packages appear while you work, so ignore errors outside your files.

## Shared names, already fixed

- `Event` variants drop the `UI_` prefix: `UI_GameLog` is `Event::GameLog(String)`, `UI_Notification` is `Event::Notification(String)`. `UI_Turnover` is `Event::UiTurnover`. See `events/mod.rs`. Add a missing event there, in the same style.
- Presentation ids: `nextPresentationId("bounce")` is `m.next_presentation("bounce")`. `presentBallFlight(.., flight)` is an emit of `Event::BallFlight` with that id and no wait. `passFlight` keeps its `PassApproach` and `PassAttempted` events and its progress numbers.
- Skill hooks: the contexts are in `skills/contexts.rs`. `foldTrigger("onPush", participants, ctx)` is `skills::folds::fold_push(m, &participants, &mut ctx)?` with `participants: &[PlayerId]`, one function per hook: `fold_dodge_declared`, `fold_dodge_resolved`, `fold_dodge_succeeded`, `fold_block_declared`, `fold_block_dice_rolled`, `fold_push`, `fold_block_result`, `fold_follow_up`, `fold_armour_break`, `fold_pickup`, `fold_catch`, `fold_pass_declared`, `fold_pass_result`, `fold_handoff_declared`, `fold_injury_roll`, `fold_casualty`, `fold_rush_declared`, `fold_jump_declared`, `fold_jump_resolved`, `fold_stand_up_roll`, `fold_turn_ending`, `fold_team_reroll_gate`. `foldBlockResult(ctx, allPlayers)` is `fold_block_result(m, &mut ctx)?`.
- `gatherParticipants(actor, target, others)` is `skills::folds::gather_participants(m, actor, Option<target>, &others) -> Vec<PlayerId>`. `playersWithin(square, players, range)` and `adjacentStanding(square, players)` are `players_within(m, square, range) -> Vec<PlayerId>` and `adjacent_standing(m, square) -> Vec<PlayerId>` over everyone, or with a list as an extra last argument when TypeScript passes fewer players: `players_within_of(m, square, range, &list)`, `adjacent_standing_of(m, square, &list)`.
- Read-only hooks: `activation_gates(player, action, teammates) -> Vec<ActivationGate>`, `activation_declared(..)`, `fold_count_assists(&mut ctx, participants: &[&Player])`, `fold_action_declared(&mut ctx)`.
- Re-rolls: `withRerollOffer(..)` is `skills::rerolls::with_reroll_offer(m, args)`. `RerollArbiter` methods are functions in `skills/reroll_arbiter.rs`: `team_reroll_available(m, team)`, `skill_reroll_available(m, player, skill)`, `once_available(m, player, skill)`, `use_once(m, player, skill)` and so on, by the snake_case rule.
- `CasualtyCause`, `InjuryResult` and `PushTier` come from `events`. One copy only.
