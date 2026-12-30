## Context

The engine is already deterministic. The dice come from one seed, `HeadlessGame` takes every action as a command, and `stateChecksum` reduces the whole state to one hash after each command. `pnpm parity` compares 330 whole matches this way, and the Deathbowl change used it to rebuild the seating without changing a two-team result. That makes a port provable instead of hopeful.

## What Rust gains

The same three pieces of work in JavaScript, in WebAssembly and as a native program, under the house lint rules with overflow checks on. Median of nine runs on an i9-11900KF with Node 22. All three give the same answer to the last digit.

| Work | JavaScript | WebAssembly | Native |
| --- | ---: | ---: | ---: |
| Weigh every square for seven players: objects, filters, sorting | 119 µs | 27 µs | 19 µs |
| Copy a match | 56 µs | 3.6 µs | 3.1 µs |
| Route search, already tuned with typed arrays | 7.8 µs | 11.9 µs | 6.3 µs |

Most of the coach looks like the first row. The route search is about 10% of Hard's time and gets slower in WebAssembly. Weighted by the profile, that suggests a coach about 2.8 times faster in the browser and 4 times faster in training. It is an estimate from small samples, not a measurement of the coach. Task 2.3 measures the real one.

The finished rules engine, measured on 20 real matches (16,284 commands) in Node 22 on an i9-11900KF: 24.6 µs a command in TypeScript, 9.8 µs in WebAssembly, 7.3 µs native. Copying a match: 281 µs against 1.7 µs. This is before any tuning.

The coach's foundation on the same machine, per board: finding routes for all players takes 378 µs in V8 and 47 µs in WebAssembly, block odds 173 µs and 15 µs. The route search that was slower in the first test is now 8 times faster, after a new layout of the board in memory.

A faster coach is not automatically a better one. Longer option lists and Legend's larger budget did not clearly beat Hard in earlier comparisons. The gain is shorter thinking and less heat on phones, and training rounds that take less time.

## Goals / Non-Goals

**Goals:** one engine in Rust for the match, the coach, simulation and training. The same rules, dice, saves and online matches as today. Every house rule for Rust enforced from the first commit.

**Non-Goals:** new rules, a stronger coach by design, new art, or a desktop app. WebAssembly threads: they need cross-origin isolation, which the Google sign-in popup does not allow (`Cross-Origin-Opener-Policy: same-origin-allow-popups`). Worker threads, each with its own engine, stay as they are.

## Decisions

### Rules first, pitch last

Starting with the pitch would replace the part that is already fast, and tie a Rust renderer to TypeScript rules through a chatty bridge. The rules come first because everything else needs them. The coach comes second because it is where players and training notice the difference.

### Replay is the proof

The TypeScript engine records matches: each command, the checksum before and after, and the dice state. The Rust engine replays them. The first command that differs names the bug. The recordings cover the 330 parity matches, the scenario cases, random-coach matches for rare actions, and Deathbowl.

Details that must match exactly:

- The seed is a plain number that grows past 32 bits and is saved that way. Rust keeps it as `i64` and narrows it only inside the dice function.
- The checksum hashes sorted JSON over UTF-16 text. Rust writes the same text.
- Sorts are stable in both languages. Iteration follows insertion order in TypeScript, so Rust uses ordered collections and never a hash map.

### A question reruns the command

The TypeScript engine pauses inside a promise when a coach must choose. There are 502 awaits in 107 files under `src/game` and `src/services`. A promise cannot be copied, so the coach rebuilds the game from a save and replays commands for each playout.

In Rust a command is plain code. It runs until it is done or asks a question nobody has answered, and then it stops. The engine keeps a copy of the match from before the command. When the answer comes, it runs the command again from that copy, with the answer at hand, and it gets to the same point because the dice are part of the match. A copy takes about 3 microseconds, so the second run costs nothing anyone could notice. Events sent before the question are not sent twice.

This keeps the translation close to line by line, and it allows a copy of a match at any moment: the copy from before the command plus the answers so far. What waits for a later command, such as a chosen block die or push direction, is plain data in the match. Animation timing moves out to the pitch.

The guide the port follows is `rust/PORTING.md`.

### WebGL2 directly, not `wgpu`

Built from the same sprite test, compressed with Brotli:

| Option | Download |
| --- | ---: |
| Phaser, today | 301 KB |
| WebGL2 through `web-sys` | 15 KB |
| `wgpu` with its WebGL2 backend | 623 KB |
| `egui`, one empty page | 1,087 KB |

The game draws textured rectangles. It needs none of what `wgpu` adds, and the browsers it supports (Chrome 87, Safari 14) need WebGL2 anyway. `web-sys` is a safe interface, so `unsafe_code = "forbid"` holds. The test crates passed the template's Clippy rules, `wasm-bindgen` included.

### Crates

| Crate | Holds | May use |
| --- | --- | --- |
| `domain` | Rules, dice, match state | nothing |
| `coach` | Planner, search, evaluation | `domain` |
| `pitch` | What to draw and when: sprites, camera, animation. Pure values, no graphics calls | `domain` |
| `screen` | WebGL2, canvas text, canvas size, pointers and the frame loop. The only crate that calls the browser | `pitch` |
| `boundary` | Saves, commands, checksums, data files | `domain`, `pitch` |
| `web` | The WebAssembly module for the page and the workers | all |
| `sim` | The native program for matches, benches and training | all but `pitch` |

`architecture.json` in `rust/` names them. `pitch` and `coach` are `no_std` like `domain`.

The template builds for size. `coach` and `domain` build for speed in the worker module, and the page module builds for size.

### One source for rosters and skills

Rosters, skills and Star Players become JSON files that both languages read. The TypeScript menus and the Rust engine share those tables.

### React menus and HUD

Keep the existing HTML controls, routing, accessibility, browser integration and styles. Rust owns the live rules, coach, input and drawing. The page submits commands and displays the position the player can currently see. Playback can trail the live match while the dice roll.

Measure the cost of the bridge in a working match. Take one snapshot when the HUD attaches. After that, send changed fields with the events that need them and flush any remaining changes when playback rests. Keep the camera, pointer motion, animation frames and sprite batches in Rust. Loading a save or rejoining a network game can still require a complete snapshot.

The profiler in `scripts/rust-parity/bridge.mjs` counts crossings and measures synchronous callback time. Check browser rendering separately before drawing conclusions about frame rate. Revisit the UI framework if profiling shows that the UI itself prevents the game from meeting its performance goals.

### A freeze while there are two engines

From the first ported rule until the TypeScript engine is deleted, a rules or coach change must land twice. During that time only bug fixes go into `src/game` rules, `src/services` and `src/simulation`, each with a recording that shows it. Art, menus, Career and sound go on as normal.

## Risks / Trade-offs

- **The port stalls with two engines.** Each stage ends in something live or deletes something. If stage 1 does not reach parity, it is deleted and nothing on the site changed.
- **The coach gains less than hoped.** Task 2.3 measures it on the S20. The owner dropped the stop rule on 30 December: everything is ported whatever the number is, and the engine is made as fast as it can be.
- **House rules cost speed.** Release builds keep overflow checks, and `[index]` is banned. The speed test already runs with both.
- **Reviews.** The repository splits pull requests at 1,000 changed lines. The code to port is about 95,000 lines, so that is around a hundred pull requests. Proposed exception: a port-only pull request may be larger when its recordings replay without a difference.
- **Rare rules nobody recorded.** The random coach reaches them. A list of commands and rules that no recording covers is part of stage 1, and each one gets a scenario.
