## 0. Measure first

- [x] 0.1 Profile Hard and Standard and find where the time goes.
- [x] 0.2 Compare WebGL2, `wgpu` and `egui` by download size under the house lint rules.
- [x] 0.3 Time house-style Rust in WebAssembly against the same code in JavaScript.

## 1. Rules in Rust, replayed against today's engine

- [x] 1.1 `rust/` workspace from the template, crates and `architecture.json` as designed, `cargo xtask check` in CI.
- [x] 1.2 Recorder: matches as commands with a checksum and dice state after each one. A report of commands and rules no recording reaches.
- [x] 1.3 Dice, state, checksum and data files. A recorded match loads and gives the same first checksum.
- [x] 1.4 Set-up, kick-off, turns, movement, dodges and pick-ups.
- [x] 1.5 Blocks, pushes, armour, injury and fouls.
- [x] 1.6 Passing, hand-offs, interceptions, bombs and throwing team-mates.
- [x] 1.7 Skills, inducements, weather, Prayers, Wizards and the game types, Deathbowl included.
- [x] 1.8a All 1,315 recordings replay without a difference.
- [ ] 1.8b Run mutation tests on every `domain` file and fix or explain survivors. The inventory includes 9,912 cargo-mutants variants across 251 files, before the exact-limit checks.
- [ ] 1.8c Complete the Kani checks. The full run proved 2,043 of 2,120 functions, with 54 unwind limits and 23 timeouts. Focused runs subsequently verified 19 of those 23 cases, including leap landings and setup line restrictions. The job for `count_restriction` and `setup_restrictions` exceeded 8 GB. The generated `Debug` checks for `PassFlight` and `RerollableRoll` still hit a timeout and an unwind limit respectively. The full suite needs another run once those are resolved.

## 2. The coach in Rust

- [x] 2.1 Verify the planner chooses the same move from the same seed. The original run matched 278,021 choices. The latest replay across 356 recordings matched 263,041 choices and all notes.
- [x] 2.2 Search: Hard and Legend with `clone()` playouts. Hard is about 12 times faster than TypeScript in WebAssembly on one thread, see `rust/SPEED.md`.
- [ ] 2.3 Measure both coaches on the Galaxy S20 with the paired run in [coach-device.md](../../../docs/technical/coach-device.md). The benchmark has been exercised on desktop Chromium.
- [x] 2.6a Profile and tune native and WebAssembly search, then check the recorded choices. See [SPEED.md](../../../rust/SPEED.md) for the measurements and workloads.
- [x] 2.6b Record native games in one pass. Complete Random and Heuristic recordings matched the reference. Both took 62 ms in the Linux comparison.
- [x] 2.4a Load Rust in the computer opponent worker by default on the port branch.
- [ ] 2.4b Publish the port when the owner requests a release.
- [x] 2.5 Local `pnpm sim`, benches and the planner training workers run the native program. Rust reports the decisions and roll positions the recorder and training scorer need.

## 3. The live match on the Rust engine

- [x] 3.1 Use one typed bridge for commands, events and queries from the page to the engine.
- [x] 3.2a Open local and computer matches on the Rust route, including the dedicated Deathbowl save slot.
- [x] 3.2b Run Career drives, league fixtures and the closing cup on the bridge. Check their results and save slots on resume.
- [x] 3.2c Play and resume online matches over the existing protocol. The mixed browser check uses an in-memory transport, checks a stale client and compares a full replay.
- [x] 3.2d Verify a complete online game through the Firebase emulator, including reconnects during a decision.
- [x] 3.3a Use native reports for detailed catalogue studies. Two complete traces matched, including player losses, skill use, luck and all 1,462 commands.
- [x] 3.3b Use Rust for activation, movement, setup eligibility, coin toss and inducement queries on the visible position. The headless comparison matched all 188 sampled positions. See [PITCH.md](../../../rust/PITCH.md).
- [x] 3.3c Exercise the new queries in Chromium. Nine gameplay tests passed with retries disabled.
- [ ] 3.3d Retire the TypeScript rules and coach. The HUD still uses a GameService on the mirrored state for turn and decision services and other reads. Arbitrary JavaScript observers that require a live headless game still use command replay. Replace those uses before removing the reference engine and ending the freeze.

## 4. The pitch in Rust

- [x] 4.1 Sprite batch, textures, camera and layered player art through WebGL2.
- [x] 4.2 Board, dugouts, venues, markers, weather, ball flight and animation timing.
- [x] 4.2a Open the sandbox, Deathbowl arena and kickoff playground on the Rust pitch.
- [x] 4.3 Mouse, touch and controller input. The pointer suite matched on 1,000 boards. Browser checks cover setup, kick-off, action menus, dice, text entry and switching from controller to mouse.
- [x] 4.3a Simulate dice tray physics in Rust and play the returned poses in Three.js using the match's recorded values.
- [x] 4.4a Both the pitch and the action menu pass the existing screenshot checks against a Phaser capture on the same Mac.
- [x] 4.4b Compare desktop `pnpm perf` on a seeded pickup. See [PITCH.md](../../../rust/PITCH.md) for the one-run measurements and limitations.
- [ ] 4.4c Check frame times and CPU use against Phaser on the Galaxy S20.
- [x] 4.5a Exclude Phaser and Cannon from the production browser build.
- [ ] 4.5b Retire the development reference once the visual and device checks pass.

## 5. React menus and match HUD

- [x] 5.1 Keep the menus, team builder, competitions and Career screens in React.
- [x] 5.2 Measure synchronous callback time and state transfers during a browser match.
- [x] 5.3 Deliver changes with events and verify that the HUD stays in sync during play and on resume, including full time with no active team.
- [ ] 5.4 Profile rendering and input on the Galaxy S20.
