import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const fixture = new URL("../../rust/recordings/random-sevens-7000.jsonl.gz", import.meta.url);
const [opening, ...turns] = gunzipSync(readFileSync(fixture))
  .toString().trim().split("\n").map(line => JSON.parse(line));

async function signIn({ code, team }) {
  const { firebaseEnvironment } = await import("/src/boundary/firebaseEnvironment.ts");
  const env = firebaseEnvironment();
  if (env.VITE_FIREBASE_USE_EMULATORS !== "true" || env.VITE_FIREBASE_PROJECT_ID !== "demo-bloodbowl")
    throw new Error("Run with the demo auth and Firestore emulators");
  const { createAccountWithEmail } = await import("/src/firebase/auth.ts");
  const { createLobby, joinLobby, selectTeam } = await import("/src/firebase/lobby.ts");
  const user = await createAccountWithEmail(crypto.randomUUID() + "@example.invalid", crypto.randomUUID());
  const lobby = code ? await joinLobby(code, user.uid, "Away") : await createLobby(user.uid, "Home");
  await selectTeam(lobby.code, user.uid, team);
  return lobby.code;
}

async function connect(code) {
  const { fetchMatch } = await import("/src/firebase/matchSaves.ts");
  const { getFirebaseAuth } = await import("/src/firebase/config.ts");
  const { HostEventBus } = await import("/src/rust/HostEventBus.ts");
  const { createRustOnlineMatch } = await import("/src/rust/lockstep.ts");
  const { setActiveOnlineMatch } = await import("/src/network/OnlineMatch.ts");
  const { loadRustModule } = await import("/src/boundary/rustHost.ts");
  const { checkOwnership, gateContextOf } = await import("/src/network/OwnershipGate.ts");
  const auth = getFirebaseAuth();
  await auth.authStateReady();
  const lobby = await fetchMatch(code);
  const eventBus = new HostEventBus();
  const { match, board } = createRustOnlineMatch({
    user: auth.currentUser, lobby, eventBus, seed: lobby.resume.rng.initialSeed,
  }, (await loadRustModule()).Host);
  setActiveOnlineMatch(match);
  match.onFatalError(error => { globalThis.problem = error; });
  board.host.attach(document.body.appendChild(document.createElement("canvas")));
  board.host.setPaced(false);
  globalThis.online = {
    match, board,
    actor(command) {
      const game = { ctx: { gameService: board.mirror.service }, pendingDecision: () => match.pendingDecision() };
      const context = gateContextOf(game, match.teams[0].id);
      return match.teams.findIndex(team => checkOwnership(command, team.id, context).allowed);
    },
  };
}

async function synchronized(tab, checksum) {
  await tab.waitForFunction(sum => globalThis.problem || (online.board.host.checksum() === sum && online.board.host.isCaughtUp()), checksum, { timeout: 8000 });
  assert.equal(await tab.evaluate(() => globalThis.problem), undefined);
}

async function persist(tab, count) {
  await tab.evaluate(() => online.match.saveState());
  await tab.waitForFunction(async wanted => {
    const { fetchMatch } = await import("/src/firebase/matchSaves.ts");
    const { resume } = await fetchMatch(online.match.code);
    return resume.applied + resume.replay.length === wanted;
  }, count, { polling: 150, timeout: 10000 });
}

async function reconnect(tab, count, checksum) {
  await persist(tab, count);
  const before = await tab.evaluate(() => online.match.pendingDecision());
  const code = await tab.evaluate(() => online.match.code);
  await tab.reload();
  await tab.evaluate(connect, code);
  await synchronized(tab, checksum);
  const after = await tab.evaluate(() => online.match.pendingDecision());
  assert.deepEqual(after, before);
  await tab.evaluate(() => online.match.sendChat("Reconnected"));
  process.stdout.write(`Restored ${after.type} after ${count} commands.\n`);
}

async function play(tabs) {
  let rejoined = false;
  for (const [i, { c, s }] of turns.entries()) {
    const side = await tabs[0].evaluate(cmd => online.actor(cmd), c);
    assert(side >= 0, `Neither coach owns ${i + 1} ${c.type}`);
    const status = await tabs[side].evaluate(async cmd => {
      const { match, board } = online;
      board.host.setPaced(false);
      const response = await match.run(cmd);
      return { ok: response.ok, reason: response.reason, checksum: board.host.checksum(), decision: !!match.pendingDecision() };
    }, c);
    assert(status.ok, `Command ${i + 1} ${c.type} refused. ${status.reason}`);
    assert.equal(status.checksum, s, `Command ${i + 1} ${c.type}`);
    await synchronized(tabs[1 - side], s);
    if (!rejoined && i >= 20 && status.decision) {
      const chooser = await tabs[0].evaluate(cmd => online.actor(cmd), turns[i + 1].c);
      await reconnect(tabs[chooser], i + 1, s);
      await tabs[1 - chooser].waitForFunction(() => online.match.chatHistory().some(m => !m.fromSelf && m.text === "Reconnected"));
      rejoined = true;
    }
  }
  assert(rejoined);
  await persist(tabs[0], turns.length);
  for (const tab of tabs) {
    assert.equal(await tab.evaluate(() => online.board.mirror.state.phase), "GAME_OVER");
    await tab.evaluate(() => online.match.close());
  }
  process.stdout.write(`Both coaches reached full time after ${turns.length} commands at ${turns.at(-1).s}.\n`);
}

async function check(browser, url) {
  const tabs = [await browser.newPage(), await browser.newPage()];
  for (const tab of tabs) {
    await tab.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
    tab.on("pageerror", e => process.stderr.write((e.stack ?? e.message) + "\n"));
    tab.on("console", m => {
      if (/\[(Online|Lockstep)\]|PERMISSION_DENIED/.test(m.text())) process.stderr.write(m.text().slice(0, 250) + "\n");
    });
    await tab.goto(new URL("/select-team?engine=rust", url).href);
  }
  const { teams, snapshot, turnManager, rng, matchStats } = opening.save;
  const code = await tabs[0].evaluate(signIn, { team: teams[0] });
  await tabs[1].evaluate(signIn, { code, team: teams[1] });
  await tabs[0].evaluate(async ({ code, snapshot, resume }) => {
    const { persistMatch } = await import("/src/firebase/matchSaves.ts");
    await persistMatch(code, snapshot, resume);
  }, { code, snapshot: { ...snapshot, turnManager }, resume: { teams, rng, matchStats, applied: 0, replay: [] } });
  await Promise.all(tabs.map(tab => tab.evaluate(connect, code)));
  for (const tab of tabs) await synchronized(tab, opening.s);
  await tabs[0].evaluate(() => online.match.sendChat("Ready"));
  await tabs[1].waitForFunction(() => online.match.chatHistory().some(m => !m.fromSelf && m.text === "Ready"));
  await play(tabs);
}

const server = await createServer({ mode: "e2e-online", server: { host: "127.0.0.1", port: 5376 } });
try {
  await server.listen();
  const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  try {
    await check(browser, server.resolvedUrls.local[0]);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
