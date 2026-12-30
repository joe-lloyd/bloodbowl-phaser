## Why

The owner wants the match to run on a custom engine written in Rust and compiled to WebAssembly, under the house rules for Rust projects: one crate per layer, complexity limits, mutation tests and Kani proofs. The menus may follow.

Measured on 29 December 2026, before planning:

- Phaser is a small part of the game. 44 files, about 7,900 lines, use it. The rules, the computer coach and the data behind them are more than ten times that.
- The drawing is not what is slow. Phaser issues two draw calls a frame, and the cost is per pixel ([perf log](../../../docs/technical/perf-log.md)). Rust does not make pixels cheaper.
- The computer coach is what is slow, on phones and in training. On a Galaxy S20 the 1.5 second limit cut 54.5% of Hard's searches short on 6 December ([coach on a phone](../../../docs/technical/coach-device.md)). Since then the coach thinks ahead while the board plays, and laptops no longer hit the limit. The phone has not been measured again.
- The coach has no hot spot. In a profile of Hard, 55% of the time is coach code, 25% rules and 7% garbage collection. The largest single function takes 4%. Moving one function to Rust would gain almost nothing, so the rules and the coach move together.

## What Changes

- A Rust workspace in `rust/`, started from the house template, with `cargo xtask check` in CI.
- The rules engine in Rust, replaying recorded matches from the TypeScript engine with the same checksum after every command.
- The computer coach in Rust, making the same choice from the same seed.
- **BREAKING** for developers: once the Rust engine runs the live match, the TypeScript rules and coach are deleted. One engine remains.
- A Rust pitch drawn through WebGL2 replaces Phaser. Phaser leaves `package.json`.
- React keeps the menus and match HUD. Measure how much work crosses the WebAssembly boundary in a live match.

## Capabilities

### New Capabilities

- `rust-engine`: the match engine, coach and pitch in Rust and WebAssembly, and the proof that they behave like the engine they replace.

### Modified Capabilities

(none: players see the same rules, saves and online matches)

## Impact

- `src/game`, `src/services`, `src/headless`, `src/simulation`: ported, then deleted.
- `src/scenes`, `src/game/elements`, `src/game/presentation`, `src/game/controllers`: ported to the Rust pitch, then deleted.
- `src/data`: rosters and skills become data files that both sides read.
- `src/ui`: 264 of 482 files import rules or types directly. They move to one typed bridge.
- `src/boundary`, `src/firebase`, `src/network`: stay in TypeScript. Firebase has no Rust library for the browser.
- Saves and online matches keep their format and checksums, so a match started before the switch can finish after it.
