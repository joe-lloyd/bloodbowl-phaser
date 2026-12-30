# The match on screen, in Rust

The TypeScript scenes, pitch elements, camera, touch and click code are the specification. The Rust pitch must look, move and answer the same. Naming, parameters and house rules are those of `PORTING.md`. The drawing layer is `crates/pitch/src/stage` (scene graph, tweens, timers, cameras, input) and `crates/pitch/src/tasks.rs`.

## Who does what

| Part | Crate | Job |
| --- | --- | --- |
| Engine | `domain` | Runs a command at once and writes down what happened |
| Playback | `pitch::playback` | Shows what happened, one event after another, at the right pace |
| Board, camera, interaction | `pitch` | Everything Phaser draws or listens to today. Pure: no clock, no browser |
| Screen | `screen` | WebGL2, pointer events, canvas text |
| Host | `web` | Owns the engine, the pitch and the screen. Talks to the page |
| Page | TypeScript, later Dioxus | HUD, menus, sound, saving, online play |

## The log and its beats

With `Voice::Showing` the engine keeps, for every event it sends, the event and a copy of the match at that moment. A copy costs under 2 microseconds.

Where the TypeScript engine waits for the screen, the Rust engine writes a beat into the same log with `m.beat(..)`. It does nothing in the other voices and is not an event, so recordings do not see it.

| TypeScript | Beat |
| --- | --- |
| `delay(ms)` | `Beat::Wait(ms)` |
| `skippableBeat(context, ms)` | `Beat::Skippable(ms)` |
| `waitForDice`, `diceShown`, `dice.landed()` | `Beat::Dice` |
| `whenMomentsComplete` | `Beat::Moments` |
| `waitForBoard` | `Beat::Board` |
| `awaitPresentation(id, ms)`, `presentBallFlight` | `Beat::Shown { id, at_most }` |
| `awaitCoach(id)` | `Beat::Coach { id }` |
| `holdPitchExits`, its release | `Beat::HoldExits`, `Beat::ReleaseExits` |

Playback walks through the log: it sets the shown match to the copy, tells the event to the board and the page, and stops at a beat until it is over. A command given while playback runs is executed at once and its log is appended. Online, replayed and fast-forwarded matches skip beats, as `withoutPacing` does today.

## Two matches

- `show.seen()`: the match as playback has shown it. Sprites, dugouts, scoreboard and camera read this one.
- `show.live()`: the match as the engine has it. Clicks, routes, previews and legal moves read this one, and only after playback has caught up, as TypeScript waits for the engine to rest.

## Events in both directions

- Every event of the engine goes to the board first, in the order the TypeScript scene subscribes, then to the page as `{name, data}`.
- The page sends its own events back (`ui:actionSelected`, `ui:rerollResponse`, `ui:pickFinish` and so on) through the host. They reach the same listeners.
- What the TypeScript scene emits for the HUD (`ui:routePreview`, `ui:updateActionSteps`, camera events) the pitch sends to the page with the same names and data.
- `gameService.movePlayer(..)` and every other call that changes the match becomes a `Command` through `show.command(..)`. Queries are domain functions on `show.live()`.

## Porting rules on top of PORTING.md

- A Phaser class becomes a struct that holds its `Node`s and a cheap `Show` handle, with methods named as in TypeScript. No global state.
- `async` methods stay `async fn`. `await tween` is `.await` on the stage's futures. `void this.play()` is `stage.spawn_for(node, ..)`. A killed tween gives `Err(Stopped)`: use `?` and let the task end, as TypeScript does.
- Never hold a `RefCell` borrow across an `.await` or a call into another component.
- `Math.random` for looks comes from a small generator in `Show`, seeded by the host.
- Colours, sizes, depths, durations, eases and texts are copied to the number.
- Read `prefers-reduced-motion`, the phone query and device pixel ratio from `show.device()`, which the host fills in and updates.
