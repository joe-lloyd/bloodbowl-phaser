# The match on screen, in Rust

The TypeScript scenes, pitch elements, camera, touch and click code are the specification. The Rust pitch must look, move and answer the same. Naming, parameters and house rules are those of `PORTING.md`. The drawing layer is `crates/pitch/src/stage` (scene graph, tweens, timers, cameras, input) and `crates/pitch/src/tasks.rs`.

## Who does what

| Part | Crate | Job |
| --- | --- | --- |
| Engine | `domain` | Runs a command at once and writes down what happened |
| Playback | `pitch::playback` | Shows what happened, one event after another, at the right pace |
| Board, camera, interaction | `pitch` | Scene graph, camera, animation and input without a browser or clock |
| Screen | `screen` | WebGL2, pointer events, canvas text |
| Player art | `pitch::art`, `painter` | Unpacks `.layer` files and paints them in team colours. `painter` is the small module the workers load |
| Host | `web` | Owns the engine, the pitch and the screen. Talks to the page |
| Page | React and TypeScript | HUD, menus, sound, saving, online transport |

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

An event that only the screen needs, such as the crowd taking the ball, goes in with `m.show_only(event, id)`, which also waits until it is shown. It stays out of the replies, so recordings do not see it either.

Playback walks through the log: it sets the shown match to the copy, tells the event to the board and the page, and stops at a beat until it is over. A command given while playback runs is executed at once and its log is appended. Online, replayed and fast-forwarded matches skip beats, as `withoutPacing` does today.

## Two matches

- `show.seen()`: the match as playback has shown it. Sprites, dugouts, scoreboard and camera read this one.
- `show.live()`: the match as the engine has it. Clicks, routes, previews and legal moves read this one, and only after playback has caught up, as TypeScript waits for the engine to rest.

## Events in both directions

- Every event goes to the board first, then to the page as `(name, data, changes)`. The page applies the changed fields before it notifies the HUD. Clear events for previews and prompts use `null` on the page. A signal with no payload, such as a board refresh, uses `undefined`.
- The page sends its own events back (`ui:actionSelected`, `ui:rerollResponse`, `ui:pickFinish` and so on) through the host. They reach the same listeners.
- What the TypeScript scene emits for the HUD (`ui:routePreview`, `ui:updateActionSteps`, camera events) the pitch sends to the page with the same names and data.
- `gameService.movePlayer(..)` and every other call that changes the match becomes a `Command` through `show.command(..)`. Queries are domain functions on `show.live()`.

## The `Show` handle

`pitch::show::Show` is the one thing every component holds. It is a cheap clone.

```rust
show.stage() -> &Stage                      // nodes, tweens, timers, cameras of the drawing engine
show.seen() -> Rc<Match>                    // the match as shown
show.live() -> Rc<Match>                    // the match as the engine has it
show.command(&Command) -> Outcome           // Done, Refused(reason) or Later
show.tell(&Event)                           // eventBus.emit: board, then page, then playback
show.acknowledge(&id)                       // tell ui:presentationAcknowledged
show.rehearse(|m| preview_block(m, a, b))   // run an engine function on a copy, tell its events
show.listen(Rank, |event| ..)               // for as long as the match is open
show.listen_while(Rank, |event| ..) -> Listening   // until the Listening is dropped
show.on_contact(|contact| ..)               // pointer contacts of the stage
show.on_key(|key| ..)                       // "Escape", "0", "1"
show.each_frame(|delta| Motion::Still)      // after every step of the stage
show.draws(|| future)                       // what "the board is drawn" waits for
show.playback() -> &Playback                // see below
show.device() -> Device                     // has_reduced_motion, is_phone, pixel_ratio
show.viewer() -> Viewer                     // company: Local, Computer, Online; team; coaches(team)
show.kit_of(TeamId) -> Kit                  // primary, secondary, after the clash rule
show.random() -> f64                        // Math.random for looks
show.files() -> Rc<dyn Files>               // json, bytes, picture, pixels
```

`seen()` and `live()` hand out an `Rc`, so holding one across an `.await` is safe. It does not change afterwards: ask again when you need the newest.

**Events.** `on!` is `scene.subscribe`. One line per event, or per group of events that lead to the same work:

```rust
use crate::show::{Show, on};

let this = Rc::clone(&dugouts);
on!(show, Dugouts, Event::PlayerPlaced(_) | Event::PlayerRemoved(_) => this.refresh());
let this = Rc::clone(&dugouts);
on!(show, Dugouts, Event::PlayerMoved(moved) => this.walk(moved));
```

The rank fixes the order, whoever subscribes first. Inside a rank the order of subscribing counts. A listener added while an event is told still hears it when its place comes later.

| Rank | TypeScript that subscribes there |
| --- | --- |
| `Venue` | `UI_PitchWeather` in `GameScene.create` |
| `Dugouts` | `Dugout`, `SidelineTerrace` |
| `Gameplay` | `GameplayInteractionController` |
| `Board` | `subscribeBoardEvents` |
| `Camera` | `CameraController` |
| `Placement` | `listenToPlacement` |
| `Phases` | `SceneOrchestrator` |
| `Markers`, `Walls`, `Callouts`, `Flights`, `Freeze` | `subscribeTurnMarkers`, `subscribeWallHits`, `subscribeSkillCallouts`, `subscribeBallFlights`, `subscribeFreezeTime` |
| `CameraFollow`, `Pad` | `followMatchWithCamera`, `followPad` |
| `Handlers` | the phase handlers, `ActionPresentation`, `actionCommands` |

An event of the page that the engine does not know belongs in `domain/src/events/page.rs`.

**Commands.** A command runs at once, and playback shows it later. `await gameService.movePlayer(..)` followed by more work is `show.command(&..)` and then `show.playback().caught_up().await`. A refusal is told as `network:commandRejected`. `Later` means the page sends the command on, as `runsCommandsLater` does: change nothing before its events arrive.

**Waiting.** Two clocks run. The stage has the pitch clock, which slows down and stops while a coach chooses. Playback has the real clock, which is `setTimeout` in TypeScript.

```rust
show.playback().clock().wait(ms).await      // setTimeout
show.playback().clock().now()               // Date.now
show.playback().spawn(async move { .. })    // a task on the real clock
show.playback().dice().in_air()             // DiceWatch.inAir
show.playback().dice().landed().await       // DiceWatch.landed
show.playback().depart_pitch(|delay| ..)    // departPitch
show.playback().is_caught_up()              // the log is empty and no beat runs
show.playback().caught_up().await           // whenEngineQuiet
show.playback().settled(Sprites::Moving).await   // whenScreenSettled
```

An event with a presentation id must be acknowledged when its animation ends, also when there is nothing to animate. Otherwise the match waits until the limit of the beat.

## Adding a component

`Board::build` in `board.rs` makes the components in the order `art`, `ground`, `players`, `camera`, `interaction`, then `freeze`, `crowd` and `phases`. Each folder owns its public type and may import the folders before it, never those after it: `cargo xtask house` refuses a circle of modules. What a later component must tell an earlier one goes through an event.

1. A type that others use has `pub fn new(show: &Show, ..) -> Rc<Self>`. A type that nobody uses has `pub fn install(show: &Show, ..)`.
2. The constructor builds the nodes from `show.live()`, then subscribes with `on!`. Closures hold `Rc::clone(&this)`. `show.close()` drops them all.
3. Do not store a closure or a later component in the type. That keeps the match in memory after it is closed.
4. Give `show.draws(..)` every motion that `Beat::Board` must wait for: `sprite.motion`, `ball.arrived()`.
5. Return `Motion::Moving` from `each_frame` only while something changes. The frame loop stops when every callback is `Still`, the stage has no tween or timer, and playback rests.

The files in `interaction/` are stand-ins until the planning package replaces them. The venue is `ground::Scenery`: picture, seats, crowd, terraces, staff and `benches()`. `callouts.rs` and `walls.rs` are the skill call-outs and wall hits. Playback starts when the stadium picture is there. `phases/` is a real port of the opening, the coin toss, the log entries and the replies of the HUD. The setup drag, saved kicks on the pad and the animations of `PlayPhaseHandler` and `ActionPresentation` are not in it.

**Camera.** `camera::CameraController` is `CameraController.ts` with the same method names; `match_camera::MatchCamera` is `matchCamera.ts`. It needs `pitch.grounds()` (world, corners, dugouts of each team, sidelines), `players.sprite(id)`, `ball.node()`, and from the interaction `mode()`, `selected_player()` and `last_waypoint()`. Wheel, right button, W A S D, arrows, `0` and `1` are bound. Touch: give `TouchController::install(show, camera, targets)` a type with the five `TouchTargets` methods. `show.surround()` is what the page has around the canvas: HUD panels, vibration, the frame of the loupe. `show.is_held("w")` tells whether a key is down.

## Porting rules on top of PORTING.md

- A Phaser class becomes a struct that holds its `Node`s and a cheap `Show` handle, with methods named as in TypeScript. No global state.
- `async` methods stay `async fn`. `await tween` is `.await` on the stage's futures. `void this.play()` is `stage.spawn_for(node, ..)`. A killed tween gives `Err(Stopped)`: use `?` and let the task end, as TypeScript does.
- Never hold a `RefCell` borrow across an `.await` or a call into another component.
- `Math.random` for looks comes from a small generator in `Show`, seeded by the host.
- Colours, sizes, depths, durations, eases and texts are copied to the number.
- Read `prefers-reduced-motion`, the phone query and device pixel ratio from `show.device()`, which the host fills in and updates.

## Player art

A player asks for his sheet. `Art` finds the files, picks the size, paints and puts the texture on the card.

```rust
art.sheets(vec![Sheet { key, model, body, layers, shades, kit, frame, density, names }]).await;
let texture = stage.texture(&key);
```

- `key` is the texture's name, `Look::texture_key()`. A key that is already on the stage, or twice in the list, is painted once.
- `model`, `body`, `layers`, `shades` and `kit` come from `Look`. `frame` and `density` come from `Figure`, and `names` is `Figure::match_frame_names()`.
- Ask for everybody in one call. The size of the art depends on all of them together, as `scaleFor` does today.
- The future ends when every player can be drawn. The texture then holds `stand.layer`: every name shows him standing, or lying from halfway through his fall. The full art replaces it under the same key when it is ready, and adds `dodge`, `swing`, `spill`, `barge` and `stagger`. So a frame that is missing now can be there later. A classic model has no stand, so the future waits for his full art.
- Pages are premultiplied, `Filter::Linear`. A frame's `size` is `Figure::frame` times the chosen scale, so a sprite's scale is `frame / (size.width * density)`, as `put_on_look` in `players/sprite/dress.rs` does.
- A failed paint is tried three times, four seconds apart. After that the stand stays.

The host paints in workers when `Files::paint` returns an arrival. The default returns `None`, and then `Art` paints on the page's own thread.

```rust
fn paint(&self, job: &PaintJob) -> Option<Arrival<Painted>>
```

The browser host in `crates/web/src/host/painters.rs` sends the look, layers and extras to up to three workers. It leaves one CPU free when possible. The host in `files.rs` streams each returned page into the screen and tracks when the texture is ready to draw. It falls back to painting locally if a worker fails. Idle workers terminate when the queue drains.

## Running the browser build

Vite runs `cargo xtask web` from `rust/` before a development server or production build when the browser files are missing or stale. Install Rust with rustup so the pinned toolchain and WebAssembly target can be selected. To rebuild after editing Rust while Vite is running, run `pnpm rust:web` and reload. The task runs the pinned wasm-bindgen and Binaryen tools and writes five generated files under `public/rust/`. The offline manifest includes them in its core set.

Local, computer, Deathbowl, Career, online, sandbox and kickoff playground matches open in Rust. React owns the menus and match HUD. Development and production run the same Rust pitch and dice simulation. The old engine query parameter has no effect. Use the historical build at `68c356562` to capture a comparison.

Sandbox scenarios create a fresh board with an isolated event bus and no match autosave. For the seeded pickup, open `/sand-box?scenario=pickup-success-seeded`. For the four-team pitch, use `/sand-box?scenario=deathbowl-arena`. The kickoff playground sends its event, kicking team, landing square and selection limit to the engine.

Practice uses the venue's original lighting and the Fair stadium for Sevens. Changing the scenario seed changes the dice and leaves the practice ground in place. In a regular match the seed selects the stadium and its lighting.

## Input and playback checks

The 30 December replay covered 315,228 pointer inputs on 1,000 boards. The engine compared 314,961 inputs event by event. Another 254 matched after playback finished and 13 reached the same state with the same decision still open. No board ended differently. Run `sim hands` with the traces described in [SPEED.md](SPEED.md) to repeat the comparison.

The browser suite also checks the actual positions of the ball, controller cursor and player sprites. A formation loaded while the controller holds a player takes precedence over that player's old square. After a Charge, the receiving side can act once the kick lands and its playback finishes. The HUD can already say PLAY while the kick is in flight.

On 30 December all 71 Chromium gameplay cases passed with retries disabled, including saving and resuming a round against three computer teams in Deathbowl. This run preceded the final stadium alignment checks. The separate tests of the page bridge, networking, controls and Career passed all 62 cases.

A subsequent pass exposed a timing issue in the practice lab. The scripted run must wait for movement playback to catch up before reading the passer's new square. With that change the planned pass reached the interception choice six times in a row without retries.

### HUD queries during playback

The action menu asks Rust about the position currently on screen through `Host`. Playback may still be showing an earlier square than the live match. Activation, prior actions, the Blitz block, movement spent, reachable squares, setup eligibility, the coin toss and the inducement offer therefore read `Show::seen()`. Asking for an offer creates a session on a copy so opening the panel cannot change the match.

For movement, Rust returns an array of integer triples. Each triple holds x, y and the cheapest cost of reaching that square. React uses the results to check targets for a Blitz or a foul. The jump search visits squares in order of movement cost and reports each square once.

A headless comparison sampled every eleventh command in `random-sevens-7000`, `clumsy-gutter-7000` and `beach-bowl-7000`, starting after the first command. All 188 positions agreed with the TypeScript service. The comparison sorted squares by coordinates before checking their costs. The 9,024 movement queries returned 215,663 matching square and cost pairs. A subsequent Chromium run used the optimized WebAssembly build with these eight methods. All nine browser tests passed with retries disabled. They covered picking and moving a player, choosing block dice, pushing, the kickoff table and Charge, setup with a controller or a mouse, camera control, ending the turn and ball-carrier synchronization.

## Comparing the pitch

The reference and Rust captures must use the same OS, Chromium version, viewport, seed and reduced motion setting. The two checkpoints in `e2e/visual/pitch-presentation.e2e.ts` use the basic scrimmage in the practice stadium. Capture the Phaser reference in an isolated checkout. Compare the Rust build with `pnpm exec playwright test --project=visual-regression --workers=1 --retries=0 --update-snapshots=none` using that platform's reference. Leave the committed Windows snapshots unchanged.

The camera rounds its scroll relative to the background image. The pitch origin in that image can be fractional. For example, the Fair stadium uses (1351.145, 1115.12). Keep the offset through placement and use the same single-precision zoom as the browser transform when drawing. An offscreen camera also accounts for the half-pixel centre of an odd-sized texture. The world and screen conversions for input keep double precision.

Both checkpoints passed in Chromium on the same Mac on 30 December. The last visible differences were in the two sideline signs. A label placed directly on the pitch rounds its coordinates against the same image origin as the camera. A label inside a container rounds within the container. The final build passed all 114 pitch tests and the 19 browser cases covering movement, controllers, touch, setup, Charge and injury timing.

## Measuring the page bridge

Open `/select-team?engine=rust` on the development build. Before starting a match, run this once in the browser console.

```js
const bridge = await import("/scripts/rust-parity/bridge.mjs")
```

Play through setup and a few turns. Run `bridge.report()` in the same tab. Reload the page to end the measurement. The profiler retains timings and string lengths, without retaining team names, events or game state.

- `calls.changes` counts explicit requests for the current state. Expect one per match when the HUD attaches.
- `calls.onEvent` measures synchronous delivery to the HUD, including parsing changes, updating the visible state and notifying subscribers. Rust has already prepared the payload when this timer starts. A React render can finish later.
- `calls.attachedUpdates` counts the state payloads attached to events. An empty payload means the position is unchanged. `calls.onRest` covers the remaining updates after playback catches up.
- `callbacksPerActiveFrame` groups callback times between animation frames. It excludes drawing, layout, worker time and idle frames. Use a browser performance recording to measure a complete frame.

### Desktop measurement on 30 December 2026

One full computer match in Chromium on the daily driver ran for 528 seconds and ended 0–2. The HUD requested the initial state once. Of 2,545 events, 712 carried changes. Another 93 updates arrived as playback came to rest. Saving and checksum requests are separate from HUD refreshes.

| Synchronous work | Median | 95th percentile | 99th percentile | Longest |
| --- | ---: | ---: | ---: | ---: |
| One event callback | 0.1 ms | 0.5 ms | 3.8 ms | 21.1 ms |
| All callbacks between animation frames with activity | 0.4 ms | 3.4 ms | 10.7 ms | 23.3 ms |

This run establishes the cost of synchronous listeners on one desktop. Mobile rendering, input latency and occasional slow callbacks still need a browser trace.

### Chromium frame timing

On 30 December 2026 the daily driver ran the same seeded pickup with each build, using `pnpm perf --config swiftshader --runs 1 --no-build --shots`. The reference used the Phaser page and Cannon solver from `68c356562`. Chromium used software WebGL. Each run measured drawn frames separately from animation callbacks.

| Scene | Phaser, drawn frames/s | Rust, drawn frames/s | Phaser, CPU ms/frame | Rust, CPU ms/frame |
| --- | ---: | ---: | ---: | ---: |
| Idle | 38.03 | 38.50 | 94.72 | 64.45 |
| Pickup | 41.19 | 49.54 | 84.44 | 65.88 |
| Held | 32.24 | 38.10 | 98.36 | 73.02 |

During the pickup, Rust drew 20% more frames per second and used 22% less CPU time per frame. CPU time adds work across threads. Rust ran first and the host load averages were 8.59 for Rust and 13.11 for Phaser. This single paired run gives a desktop estimate only. A hardware WebGL run on the Galaxy S20 is still outstanding.

The separate comparison video starts with a saved Wood Elf vs Ogre match, seed 7000, after 19 commands. Both sides select Ogre 3 and walk from (13, 6) to (15, 8). The final three-die throw uses the same fixed values in each tray. It is a visual demonstration independent of the match RNG.

## Checking online saves

With the generated browser files in place and the development server running on a browser test machine, run `node scripts/rust-parity/online.mjs` from the repository root. It uses port 3000 by default. To specify another port, pass the local URL as the first argument. The check opens separate Chromium tabs for TypeScript and Rust and replays a saved online game over local transports. The clients must agree on protocol version and reach full time with the recorded command count and checksum. It uses no Firebase lobby.

The separate browser check on 30 December played the opening between a Rust host and a TypeScript guest, switched the guest to Rust using the saved position and rejoined after a placement. A guest with the wrong score then received a full resync. The two clients agreed after both kinds of reconnect.

Run the following command at the repository root for the Firebase check. It uses two disposable emulator accounts and allows browser traffic only to the loopback host.

```sh
pnpm dlx firebase-tools@15.34.1 emulators:exec --only auth,firestore --project demo-bloodbowl "node scripts/rust-parity/firebase.mjs"
```

On 30 December, the two clients restored the same unanswered reroll after command 27. Both finished all 454 commands at checksum `88f28783`. The test reloads the deciding browser, verifies the full question and waits for a chat message to confirm that the peer is listening again.

## Dice tray

On the Rust route, `pitch::tray` simulates the throw in one call to `Host.throwTray`. The match has already rolled the dice. The tray receives only the number of faces on each die and a separate visual seed. It cannot consume match randomness or choose the result. Three.js uses the existing face labels to put each recorded value on the face that came to rest on top.

The solver advances at 120 Hz with gravity, angular motion, friction, restitution and contacts against the floor, tray walls and other dice. Block dice and D6s use a cube. D8s and D16s use the same bipyramid dimensions and face ordering as the meshes. It samples 60 poses per second. It retries an unsettled throw or an unclear top face using the next visual seed values.

Each frame holds eight numbers per die in throw order. They are position `x y z`, quaternion `x y z w` and impact strength. The array ends with one zero-based top face per die. The page plays the poses, merges nearby sounds and handles hurrying, skipping and picking. The coin toss has its own animation. The browser has no separate development solver.

### Measuring a throw

After building the browser files, run `node --import tsx scripts/rust-parity/tray.mjs` on a test machine. This times 100 throws per group in each simulator and checks the final pose against the mesh normals. Rust uses visual seeds 0 through 99. Cannon uses its usual random launches. To repeat the historical Cannon measurement, run the script at the reference revision with the same groups of dice. Timing includes decoding the Rust poses and excludes drawing and sound.

Median milliseconds per throw on the daily driver with Node 24, 30 December 2026.

| Dice | Rust in WebAssembly | Cannon |
| --- | ---: | ---: |
| One D6 | 0.11 | 0.82 |
| One D8 | 0.11 | 0.79 |
| One D16 | 0.17 | 1.74 |
| Two D6s | 0.22 | 1.55 |
| Three block dice | 0.38 | 2.46 |
| D6, D8 and D16 | 0.62 | 3.69 |
| Six D6s | 1.17 | 7.17 |
| Two each of D6, D8 and D16 | 2.36 | 12.88 |

In a separate Chromium run, all 1,260 throws settled on the same top faces that Three.js read from their final poses. Median time including decoding was 0.3 ms. The 95th percentile was 2.6 ms and the slowest throw took 26.4 ms. In a live weather roll the page called `Host.throwTray` once. The browser also selected the middle die correctly in both a mixed throw and a three-block-dice throw.

## Updating player artwork

When you change a roster’s models, sprite manifest, ground contact data or ball grips, rebuild the Rust catalogue from the repository root.

```sh
node --import tsx scripts/rust-parity/figures.ts
node --import tsx scripts/rust-parity/palettes.ts
```

Commit the changed files in `rust/data/` with the artwork. The pitch reads player models and animation data from `figures.txt` and classic colours from `palettes.txt`. For a player who releases the ball from a hand or jaw, add the model to `PASS_GRIP_MODELS` in `src/game/elements/ballGrip.ts` and supply the grip coordinates. The generator records that choice for Rust.
