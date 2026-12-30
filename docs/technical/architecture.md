# Architecture

React owns navigation and coaching controls. Rust runs each live match, resolves
decisions and draws the board, including the dice tray. Development and production
use the same WebAssembly build. Run `pnpm rust:web` to rebuild it explicitly.

## Entry points

| Area | Start here | Responsibility |
| --- | --- | --- |
| Navigation | [App.tsx](../../src/ui/App.tsx) | Menus, teams, competitions and match routes |
| Match view | [useRustMatch.ts](../../src/rust/useRustMatch.ts) | Start and dispose a match |
| Browser bridge | [RustMatch.ts](../../src/rust/RustMatch.ts) | Bind the canvas, controls, events and saves |
| Match host | [host](../../rust/crates/web/src/host/) | WebAssembly entry points, commands and queries |
| Rules | [domain](../../rust/crates/domain/src/) | The match state and its transitions |
| Rendering | [pitch](../../rust/crates/pitch/src/) and [painter](../../rust/crates/painter/src/) | Scene, input, animation and drawing |
| Computer coach | [coach](../../rust/crates/coach/src/) | Candidate selection and scoring |
| Simulations | [runMatch.ts](../../src/simulation/runMatch.ts) and [sim](../../rust/crates/sim/src/) | Run coach pairs and generate recordings |

## Layers

[`architecture.json`](../../architecture.json) says which part of `src/` may use
which other part. `pnpm lint` reads it through
[`lint/layers.mjs`](../../lint/layers.mjs), and a change that breaks it fails.

| Layer | Holds | May use |
| --- | --- | --- |
| `rules` | Who may block, what a roll needs, what a team costs | Only itself and `zod` |
| `outside` | Saving, internet, dice, the running match, the computer coach | `rules` |
| `screens` | Menus, the drawn pitch, camera, touch and clicks | `rules` and `outside` |

The rules also may not read the clock, roll their own dice, touch storage, log or
start a timer. They take those values as parameters.

`src/game/` holds two layers. The pitch code in `game/elements/`,
`game/presentation/` and `game/controllers/{camera,handlers,interaction}/` belongs
to `screens`. Everything else there is `rules`.

Files that broke this when the list was written are in
[`oxlint-suppressions.json`](../../oxlint-suppressions.json) under `house/layers`,
with a count each. A count may only go down. When you fix one, lower its number by
hand, because `oxlint --prune-suppressions` also drops other entries. The layer rules cover TypeScript. The Rust workspace has separate
crate boundaries and checks.

## Commands, rules and presentation

[MatchRegistry](../../src/services/MatchServices.ts) connects the HUD to the
active match. [RustGameService](../../src/rust/RustGameService.ts) reads the
[mirror](../../src/rust/Mirror.ts) and queries Rust for decisions, movement
and eligibility. Commands go to the host, which returns state changes and
events. The event bus delivers those events to React and the match log.
Online games use [lockstep](../../src/rust/lockstep.ts) to send commands to
the other coach. Both browsers run the rules locally.

[Rule searches](../../src/rust/ruleSearch.ts) run a host without a canvas.
[Competition fixtures](../../src/competition/playFixture.ts) use Rust for
computer matches, then apply the result to the competition in TypeScript.
The browser still manages rosters, season draws and saved teams.

The simulation CLI sends a fresh opening or saved position to Rust and reads
the result, including any requested training or study data. The terminal,
parity tests, custom JavaScript coaches and explicit `BB_SIM_ENGINE=typescript`
runs use the [headless reference](../../src/headless/HeadlessGame.ts). Keep
those imports out of browser entry points.

[RosterTemplates.ts](../../src/data/RosterTemplates.ts) defines roster data.
[skillCatalog.ts](../../src/data/skillCatalog.ts) contains skill metadata and
UI hints. See the [sprite pipeline](../../scripts/sprites/README.md) for art generation.

## Persistence

Team persistence uses the repository interface in
[`TeamManager.ts`](../../src/game/managers/TeamManager.ts).
[`teamPersistence.ts`](../../src/data/persistence/teamPersistence.ts) normalizes
stored data and hydrates live teams from roster definitions. Signed-out play
uses local storage. Signing in swaps to a cloud-backed team repository.

[`MatchSaveRepository.ts`](../../src/game/persistence/MatchSaveRepository.ts)
stores the local resume point. A signed-in coach also has it in the account, at
`users/{uid}/saved-matches/match`. When the device and the account hold two
different matches, the older one moves to `users/{uid}/saved-matches/other` and
the menu offers both. It also stays on the device until the account has it. The
seeds of finished and discarded matches go to `users/{uid}/saved-matches/gone`,
so an old copy on another device does not bring one back. [`newestSave.ts`](../../src/game/persistence/newestSave.ts)
decides which is which, and is proven. The save format in
[`serialization.ts`](../../src/headless/serialization.ts) carries teams, engine
state, drive state and replay information. It is separate from the runtime
object graph. Competition persistence lives in
[`src/competition/`](../../src/competition/).

## Online matches

[`OnlineMatch.ts`](../../src/network/OnlineMatch.ts) builds an engine in each
browser. [`LockstepSession.ts`](../../src/network/LockstepSession.ts) exchanges
ordered commands and checks state checksums. A mismatch requests resync.
Firebase provides authentication, storage and transport; it does not run an
authoritative match engine.

Keep changes to command payloads, save data and resync data consistent. These
are external boundaries even when local play also uses their types. Read the
[active lockstep tasks](../../openspec/changes/online-lockstep-play/tasks.md)
and [status page](../STATUS.md#online-play) before changing network behaviour.

### What an online match stores

| Document | Holds | Written |
| --- | --- | --- |
| `games/{code}` | The lobby, both teams and the clock | When one of them changes |
| `games/{code}/saves/latest` | The match to resume | Once a turn |
| `games/{code}/presence/{uid}` | When that coach was last here | Every 6 seconds |
| `games/{code}/outbox/{uid}/messages/{id}` | What that coach sent | Once a message |

Firestore sends a whole document to every listener when any part of it changes.
Keep anything that changes often out of the lobby, and keep the lobby small.

Match saves and dice logs are stored packed: JSON, compressed, with a checksum
([`packed.ts`](../../src/boundary/packed.ts)). Readers also accept the older
unpacked form. The teams in a lobby stay unpacked, so a coach on an older app can
still read the lobby.

Two scripted coaches played the same teams before and after this split, on
23 December 2026, with a proxy counting the bytes. These are for one coach over a
whole match, about four minutes at that speed:

| | Before | After |
| --- | ---: | ---: |
| Received | 12.7 MB | 1.2 MB |
| Sent | 1.8 MB | 0.41 MB |

Scripted coaches play fast. Before the split every six-second stamp sent the
whole lobby to both coaches, 1 MB a minute each, so a 45-minute match between
people came to about 56 MB received. It is now about 1.5 MB. Both are worked out
from the rates above.

Away from online matches, the cloud copy of a saved match went from 42 KB to
3 KB each time it is sent, and a match's dice logs from 1.7 MB to 0.13 MB.

## Where to put a change

- Put rule calculations and legality in the engine, with headless behaviour tests.
- Put render state, sprites and camera work in the Rust pitch and painter crates.
- Put menus, prompts and player-facing controls in React components.
- Parse persisted and network data at their boundaries before handing it to rules.
- Extend shared scenario cases when behaviour must agree across engine and UI.

See [testing](testing-guide.md) for the checks that exercise these boundaries.
