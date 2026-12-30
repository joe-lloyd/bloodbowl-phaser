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
- [ ] 1.8 All recordings replay without a difference. Mutation tests on every `domain` file, survivors fixed or explained.

## 2. The coach in Rust

- [x] 2.1 Planner: same choice from the same seed over the parity matches. 278,021 recorded choices, none different.
- [x] 2.2 Search: Hard and Legend with `clone()` playouts. Hard is about 12 times faster than TypeScript in WebAssembly on one thread, see `rust/SPEED.md`.
- [ ] 2.3 Measure both coaches on the Galaxy S20 the way `docs/technical/coach-device.md` describes.
- [ ] 2.6 Make the engine and the coach as fast as they can be: profile, tune, and prove with the recordings that nothing changed.
- [ ] 2.4 Ship: search workers load the Rust module. The first change players can notice.
- [ ] 2.5 `pnpm sim`, benches and training run the native program.

## 3. The live match on the Rust engine

- [x] 3.1 Use one typed bridge for commands, events and queries from the page to the engine.
- [x] 3.2a Open local and computer matches on the opt-in Rust route, including the dedicated Deathbowl save slot.
- [x] 3.2b Run Career drives, league fixtures and the closing cup on the bridge. Check their results and save slots on resume.
- [x] 3.2c Play and resume online matches over the existing protocol. The mixed browser check uses an in-memory transport, checks a stale client and compares a full replay.
- [ ] 3.2d Verify a complete online game through the Firebase emulator, including reconnects during a decision.
- [ ] 3.3 Delete the TypeScript rules and coach. The freeze ends.

## 4. The pitch in Rust

- [x] 4.1 Sprite batch, textures, camera and layered player art through WebGL2.
- [ ] 4.2 Board, dugouts, venues, markers, weather, ball flight and animation timing.
- [ ] 4.3 Mouse, touch and controller input.
- [x] 4.3a Simulate dice tray physics in Rust and play the returned poses in Three.js using the match's recorded values.
- [ ] 4.4 Same pictures as Phaser on the visual suite, and no slower on `pnpm perf` and on the S20.
- [ ] 4.5 Remove Phaser.

## 5. React menus and match HUD

- [x] 5.1 Keep the menus, team builder, competitions and Career screens in React.
- [x] 5.2 Measure synchronous callback time and state transfers during a browser match.
- [x] 5.3 Deliver changes with events and verify that the HUD stays in sync during play and on resume, including full time with no active team.
- [ ] 5.4 Profile rendering and input on the Galaxy S20.
