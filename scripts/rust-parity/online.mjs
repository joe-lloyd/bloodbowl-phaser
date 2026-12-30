import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { chromium } from "@playwright/test";

const file = new URL("../../rust/recordings/random-sevens-7000.jsonl.gz", import.meta.url);
const [opening, ...turns] = gunzipSync(readFileSync(file))
  .toString().trim().split("\n").map(line => JSON.parse(line));

function lobbyForReplay() {
  const { teams, snapshot, turnManager, rng, matchStats } = opening.save;
  const seat = (uid, team) => ({ uid, team, displayName: uid, ready: true });
  return {
    code: "OFFLINE",
    hostUid: "home",
    guestUid: "away",
    players: { home: seat("home", teams[0]), away: seat("away", teams[1]) },
    settings: { gameType: "sevens", progressionEnabled: false, turnSeconds: 0, timeoutBankMs: 0 },
    status: "active",
    snapshot: { ...snapshot, turnManager },
    resume: { teams, rng, matchStats, replay: turns.map(turn => turn.c), applied: 0 },
  };
}

async function replayInTab({ lobby, rust }) {
  const { setActiveOnlineMatch } = await import("/src/network/OnlineMatch.ts");
  const { createHeadlessOnlineMatch } = await import("/src/network/headlessOnlineMatch.ts");
  const { EventBus } = await import("/src/services/EventBus.ts");
  const { MatchRegistry } = await import("/src/services/MatchServices.ts");
  const { HostEventBus } = await import("/src/rust/HostEventBus.ts");
  const { createRustOnlineMatch } = await import("/src/rust/lockstep.ts");
  const { loadRustModule } = await import("/src/boundary/rustHost.ts");
  const uid = rust ? lobby.hostUid : lobby.guestUid;
  const eventBus = rust ? new HostEventBus() : new EventBus();
  const ready = Promise.withResolvers();
  const transport = {
    async send(envelope) {
      if (envelope.kind === "hello") ready.resolve(envelope.payload);
    },
    subscribe() { return () => {}; },
    close() {},
  };
  const options = {
    lobby, user: { uid, displayName: uid }, eventBus, seed: lobby.resume.rng.initialSeed, transport,
  };
  const { match, board } = rust
    ? createRustOnlineMatch(options, (await loadRustModule()).Host)
    : { match: createHeadlessOnlineMatch(options) };
  setActiveOnlineMatch(match);
  if (board) board.host.attach(document.body.appendChild(document.createElement("canvas")));
  try {
    const hello = await ready.promise;
    return { ...hello, phase: MatchRegistry.getInstance().gameService.getPhase() };
  } finally {
    match.close();
    setActiveOnlineMatch(null);
  }
}

async function run(browser, url, rust) {
  const tab = await browser.newPage();
  await tab.route("**/*", route => new URL(route.request().url()).origin === url.origin
    ? route.continue()
    : route.abort());
  await tab.goto(url.href);
  return tab.evaluate(replayInTab, { lobby: lobbyForReplay(), rust });
}

async function checkOnlineReplay(base) {
  const url = new URL("/select-team?engine=rust", base);
  assert(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  try {
    const [rust, reference] = await Promise.all([run(browser, url, true), run(browser, url, false)]);
    assert.deepEqual(rust, reference);
    assert.equal(rust.applied, turns.length);
    assert.equal(rust.checksum, turns.at(-1).s);
    assert.equal(rust.phase, "GAME_OVER");
    process.stdout.write(`Both clients applied ${rust.applied} commands and reported ${rust.checksum}.\n`);
  } finally {
    await browser.close();
  }
}

await checkOnlineReplay(process.argv[2] ?? "http://127.0.0.1:3000");
