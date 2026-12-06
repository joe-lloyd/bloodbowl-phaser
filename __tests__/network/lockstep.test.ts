import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import {
  createSimGame,
  grantSimInducements,
  runMatch,
} from "../../src/simulation/runMatch";
import { heuristicCoach } from "../../src/simulation/coaches/heuristic";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { stateChecksum } from "../../src/headless/checksum";
import { LockstepSession } from "../../src/network/LockstepSession";
import {
  createInMemoryTransportPair,
  type Transport,
} from "../../src/network/transport";
import { type Envelope } from "../../src/network/envelope";
import {
  type CommandResponse,
  type HeadlessCommand,
} from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GameEventNames } from "../../src/types/events";
import { trackEngineWork } from "../../src/game/core/GameFlowManager";
import { refusalMessage } from "../../src/network/OwnershipGate";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const HOST_MOVE_STEP = 29;
const LATE_TURN_STEP = 28;

const SETUP_COMMANDS = new Set([
  "place-player",
  "remove-player",
  "swap-players",
  "apply-formation",
  "confirm-setup",
]);
const isSetupCommand = (envelope: Envelope) =>
  envelope.kind === "command" &&
  SETUP_COMMANDS.has(envelope.payload.command.type);

interface SeenMove {
  from: { x: number; y: number } | null | undefined;
  path: { x: number; y: number }[];
}

async function pair(seed: number) {
  const recording = await runMatch({
    seed,
    rosters: ["Human", "Orc"],
    coaches: [heuristicCoach, heuristicCoach],
  });
  const build = async () => {
    const game = createSimGame(
      seed,
      recording.rosters,
      recording.rerolls,
      recording.lineup
    );
    await grantSimInducements(game);
    return game;
  };
  const [hostGame, guestGame] = [await build(), await build()];
  const [hostEnd, guestEnd] = createInMemoryTransportPair();
  const resyncs = { host: 0, guest: 0 };
  const session = (
    game: HeadlessGame,
    transport: Transport,
    side: "host" | "guest"
  ) =>
    new LockstepSession({
      transport,
      game,
      selfId: `${side}-uid`,
      myTeamId: side === "host" ? game.ctx.teams[0].id : game.ctx.teams[1].id,
      peerTeamId: side === "host" ? game.ctx.teams[1].id : game.ctx.teams[0].id,
      hostTeamId: game.ctx.teams[0].id,
      onResynced: () => resyncs[side]++,
    });
  return {
    recording,
    hostGame,
    guestGame,
    hostEnd,
    guestEnd,
    host: session(hostGame, hostEnd, "host"),
    guest: session(guestGame, guestEnd, "guest"),
    resyncs,
  };
}

async function settle(...sessions: LockstepSession[]) {
  for (let i = 0; i < 3; i++) {
    await tick();
    for (const session of sessions) await session.whenIdle();
  }
}

async function play(
  host: LockstepSession,
  guest: LockstepSession,
  command: HeadlessCommand
): Promise<{ side: "host" | "guest"; response: CommandResponse }> {
  const byHost = await host.run(command);
  if (byHost.ok || !/not-your|host-only/.test(byHost.reason ?? ""))
    return { side: "host", response: byHost };
  return { side: "guest", response: await guest.run(command) };
}

async function playSteps(
  host: LockstepSession,
  guest: LockstepSession,
  steps: readonly { command: HeadlessCommand }[]
) {
  for (const step of steps) {
    await play(host, guest, step.command);
    await settle(host, guest);
  }
}

function okCount(
  sides: readonly { side: string; ok: boolean }[],
  side: string
) {
  return sides.filter((entry) => entry.side === side && entry.ok).length;
}

function dropFirst(
  matches: (envelope: Envelope) => boolean,
  send: (envelope: Envelope) => Promise<void>
) {
  const state = { dropped: false };
  const sendUnlessDropped = async (envelope: Envelope) => {
    if (!state.dropped && matches(envelope)) {
      state.dropped = true;
      return;
    }
    await send(envelope);
  };
  return { send: sendUnlessDropped, state };
}

function latch() {
  const state: { open: (() => void) | null } = { open: null };
  const gate = new Promise<void>((resolve) => {
    state.open = resolve;
  });
  return {
    gate,
    release: () => {
      fixtureValue(state.open)();
    },
  };
}

function holdFirstExecute(game: HeadlessGame, gate: Promise<void>) {
  const realExecute = game.execute.bind(game);
  game.execute = async (command: HeadlessCommand) => {
    game.execute = realExecute;
    await gate;
    return realExecute(command);
  };
}

function offPitch(command: HeadlessCommand): HeadlessCommand {
  if (command.type !== "move") throw new Error("expected a move");
  return { ...command, path: [{ x: -3, y: -3 }] };
}

function watchMoves(game: HeadlessGame, seen: SeenMove[]) {
  return (command: HeadlessCommand) => {
    if (command.type !== "move") return;
    const player = game.ctx.gameService.getPlayerById(command.playerId);
    seen.push({
      from: player?.gridPosition && { ...player.gridPosition },
      path: command.path,
    });
  };
}

describe("lockstep sessions", () => {
  it("play a whole match with each command run by its coach and replayed by the other", async () => {
    const { recording, hostGame, guestGame, host, guest, resyncs } =
      await pair(4242);
    const sides: { side: "host" | "guest"; ok: boolean }[] = [];

    for (const [index, step] of recording.steps.entries()) {
      const { side, response } = await play(host, guest, step.command);
      await settle(host, guest);
      expect({ step: index, checksum: stateChecksum(hostGame) }).toEqual({
        step: index,
        checksum: stateChecksum(guestGame),
      });
      expect(response.ok).toBe(step.ok);
      sides.push({ side, ok: response.ok });
    }

    expect(hostGame.snapshot().phase).toBe(recording.final.phase);
    expect(okCount(sides, "host")).toBeGreaterThan(50);
    expect(okCount(sides, "guest")).toBeGreaterThan(50);
    expect(resyncs).toEqual({ host: 0, guest: 0 });
  }, 120_000);

  it("heals a dropped command with a resync from the side that is ahead", async () => {
    const { recording, hostGame, guestGame, hostEnd, host, guest, resyncs } =
      await pair(77);
    const steps = recording.steps.slice(0, 120);
    const realSend = hostEnd.send.bind(hostEnd);
    const drop = dropFirst((envelope) => envelope.kind === "command", realSend);

    await playSteps(host, guest, steps.slice(0, 60));
    hostEnd.send = drop.send;
    await playSteps(host, guest, steps.slice(60, 61));
    hostEnd.send = realSend;
    await playSteps(host, guest, steps.slice(61));
    await settle(host, guest);

    expect(resyncs.guest + resyncs.host).toBeGreaterThan(0);
    expect(stateChecksum(guestGame)).toBe(stateChecksum(hostGame));
  }, 120_000);

  it("catches a drifted engine by its checksum and rebuilds it", async () => {
    const { recording, hostGame, guestGame, host, guest, resyncs } =
      await pair(91);
    const steps = recording.steps.slice(0, 80);
    await playSteps(host, guest, steps.slice(0, 40));
    guestGame.ctx.rng.rollDie(6);
    await playSteps(host, guest, steps.slice(40));

    expect(resyncs.guest + resyncs.host).toBeGreaterThan(0);
    expect(stateChecksum(guestGame)).toBe(stateChecksum(hostGame));
  }, 120_000);

  it("a reloaded page with an older save is caught up by the hello", async () => {
    const { recording, hostGame, guestEnd, host, guest, resyncs } =
      await pair(5150);
    await playSteps(host, guest, recording.steps.slice(0, 50));
    guest.close();

    const reloaded = createSimGame(
      5150,
      recording.rosters,
      recording.rerolls,
      recording.lineup
    );
    await grantSimInducements(reloaded);
    const after = new LockstepSession({
      transport: guestEnd,
      game: reloaded,
      selfId: "guest-uid",
      myTeamId: reloaded.ctx.teams[1].id,
      peerTeamId: reloaded.ctx.teams[0].id,
      hostTeamId: reloaded.ctx.teams[0].id,
      onResynced: () => resyncs.guest++,
    });
    await after.sendHello();
    await settle(host, after);

    expect(resyncs.guest).toBe(1);
    expect(stateChecksum(reloaded)).toBe(stateChecksum(hostGame));
    expect(after.appliedCommands()).toBe(host.appliedCommands());
  }, 120_000);

  it("rolls the opening weather on both engines once both coaches are ready", async () => {
    const make = () =>
      new HeadlessGame({
        seed: 8128,
        startingPhase: GamePhase.SETUP,
        startingSubPhase: SubPhase.INTRO,
      });
    const hostGame = make();
    const guestGame = new HeadlessGame({
      seed: 8128,
      startingPhase: GamePhase.SETUP,
      startingSubPhase: SubPhase.INTRO,
      teams: [structuredClone(hostGame.ctx.teams[0]), structuredClone(hostGame.ctx.teams[1])],
    });
    const [hostEnd, guestEnd] = createInMemoryTransportPair();
    const ids = {
      hostTeamId: hostGame.ctx.teams[0].id,
      myTeamId: hostGame.ctx.teams[0].id,
      peerTeamId: hostGame.ctx.teams[1].id,
    };
    const desyncs: string[] = [];
    const onDesync = (detail: string) => { desyncs.push(detail); };
    const host = new LockstepSession({
      ...ids,
      transport: hostEnd,
      game: hostGame,
      selfId: "host-uid",
      onDesync,
    });
    const guest = new LockstepSession({
      ...ids,
      myTeamId: ids.peerTeamId,
      peerTeamId: ids.myTeamId,
      transport: guestEnd,
      game: guestGame,
      selfId: "guest-uid",
      onDesync,
    });
    const rolls: string[] = [];
    hostGame.ctx.eventBus.on(
      GameEventNames.DiceRoll,
      (roll: { rollType: string }) => { rolls.push(roll.rollType); }
    );

    const [hostEarly, guestReady] = await Promise.all([
      host.run({ type: "ready-weather", teamId: hostGame.ctx.teams[0].id }),
      guest.run({ type: "ready-weather", teamId: hostGame.ctx.teams[1].id }),
    ]);
    await settle(host, guest);
    expect(hostEarly).toMatchObject({ ok: false, reason: "not-your-turn" });
    expect(guestReady.ok).toBe(true);

    expect(rolls).toEqual([]);
    expect(hostGame.snapshot().weatherReady).toEqual([hostGame.ctx.teams[1].id]);
    expect(stateChecksum(guestGame)).toBe(stateChecksum(hostGame));

    const forOther = await guest.run({
      type: "ready-weather",
      teamId: hostGame.ctx.teams[0].id,
    });
    expect(forOther.ok).toBe(false);

    const hostReady = await host.run({
      type: "ready-weather",
      teamId: hostGame.ctx.teams[0].id,
    });
    await settle(host, guest);

    expect(hostReady.ok).toBe(true);
    expect(desyncs).toEqual([]);
    expect(rolls).toEqual(["Weather"]);
    expect(guestGame.snapshot().weather).toBe(hostGame.snapshot().weather);
    expect(stateChecksum(guestGame)).toBe(stateChecksum(hostGame));
  });

  it("hands the other coach's move to the watcher before it runs, so the whole path can be drawn", async () => {
    const { recording, guestGame, host, guest, guestEnd } = await pair(4242);
    guest.close();
    const seen: SeenMove[] = [];
    const watcher = new LockstepSession({
      transport: guestEnd,
      game: guestGame,
      selfId: "guest-uid",
      myTeamId: guestGame.ctx.teams[1].id,
      peerTeamId: guestGame.ctx.teams[0].id,
      hostTeamId: guestGame.ctx.teams[0].id,
      onPeerCommand: watchMoves(guestGame, seen),
    });
    await playSteps(host, watcher, recording.steps.slice(0, HOST_MOVE_STEP + 1));

    expect(seen).toEqual([{ from: { x: 6, y: 5 }, path: [{ x: 7, y: 4 }] }]);
  }, 120_000);
});

describe("lockstep sessions send before they animate", () => {
  it("delivers a command to the other engine while the acting screen is still playing it out", async () => {
    const { recording, hostGame, guestGame, host, guest, resyncs } =
      await pair(4242);
    const held = latch();
    holdFirstExecute(hostGame, held.gate);

    const guestBefore = stateChecksum(guestGame);
    const running = host.run(fixtureValue(recording.steps[0]).command);
    await settle(guest);
    expect(stateChecksum(hostGame)).toBe(guestBefore);
    expect(stateChecksum(guestGame)).not.toBe(guestBefore);

    held.release();
    const response = await running;
    await settle(host, guest);
    expect(response.ok).toBe(fixtureValue(recording.steps[0]).ok);
    expect(stateChecksum(guestGame)).toBe(stateChecksum(hostGame));
    expect(resyncs).toEqual({ host: 0, guest: 0 });
  }, 120_000);

  it("keeps both engines level when the acting engine refuses a command it already sent", async () => {
    const { recording, hostGame, guestGame, host, guest, resyncs } =
      await pair(4242);
    await playSteps(host, guest, recording.steps.slice(0, HOST_MOVE_STEP));

    const refused = await host.run(
      offPitch(fixtureValue(recording.steps[HOST_MOVE_STEP]).command)
    );
    await settle(host, guest);
    expect(refused).toMatchObject({
      ok: false,
      reason: "command-failed: Invalid Move",
    });
    expect(stateChecksum(guestGame)).toBe(stateChecksum(hostGame));

    await playSteps(host, guest, recording.steps.slice(HOST_MOVE_STEP, HOST_MOVE_STEP + 1));
    expect(stateChecksum(guestGame)).toBe(stateChecksum(hostGame));
    expect(resyncs).toEqual({ host: 0, guest: 0 });
  }, 120_000);

  it("refuses a command as late for the turn when the turn ends while the screen plays out", async () => {
    const { recording, hostGame, guestGame, guestEnd, host, guest, resyncs } =
      await pair(4242);
    const sent: string[] = [];
    await playSteps(host, guest, recording.steps.slice(0, LATE_TURN_STEP));

    const held = latch();
    const playing = trackEngineWork(held.gate);
    const click = host.run(fixtureValue(recording.steps[LATE_TURN_STEP]).command);
    await tick();

    await hostGame.execute({ type: "end-turn" });
    await guestGame.execute({ type: "end-turn" });
    const before = stateChecksum(guestGame);
    guestEnd.subscribe((envelope) => { sent.push(envelope.kind); });
    held.release();
    await playing;
    const late = await click;
    await settle(host, guest);

    expect(stateChecksum(guestGame)).toBe(before);
    expect(late).toMatchObject({ ok: false, reason: "not-your-turn" });
    expect(refusalMessage(fixtureValue(late.reason))).toBe(
      "Your turn has ended, so that was not played."
    );
    expect(sent).not.toContain("command");
    expect(resyncs).toEqual({ host: 0, guest: 0 });
  }, 120_000);

  it("heals a lost settled message with a resync, as any lost message", async () => {
    const { recording, hostGame, guestGame, hostEnd, host, guest, resyncs } =
      await pair(77);
    const realSend = hostEnd.send.bind(hostEnd);
    const drop = dropFirst((envelope) => envelope.kind === "settled", realSend);
    hostEnd.send = drop.send;
    await playSteps(host, guest, recording.steps.slice(0, 80));
    hostEnd.send = realSend;
    await settle(host, guest);

    expect(drop.state.dropped).toBe(true);
    expect(resyncs.guest + resyncs.host).toBeGreaterThan(0);
    expect(stateChecksum(guestGame)).toBe(stateChecksum(hostGame));
  }, 120_000);
});

describe("a resync during setup", () => {
  it("leaves both engines identical, so every later setup command counts on both", async () => {
    const { recording, hostGame, guestGame, guestEnd, host, guest, resyncs } =
      await pair(4242);
    const realSend = guestEnd.send.bind(guestEnd);
    const drop = dropFirst(isSetupCommand, realSend);
    guestEnd.send = drop.send;

    const setupSteps = recording.steps.slice(
      0,
      recording.steps.findIndex((step) => step.command.type === "kick-ball")
    );
    const counted: number[][] = [];
    for (const step of setupSteps) {
      await play(host, guest, step.command);
      await settle(host, guest);
      expect(stateChecksum(hostGame)).toBe(stateChecksum(guestGame));
      counted.push([host.appliedCommands(), guest.appliedCommands()]);
    }

    expect(drop.state.dropped).toBe(true);
    expect(resyncs).toEqual({ host: 1, guest: 0 });
    expect(counted).toEqual(setupSteps.map((_, index) => [index + 1, index + 1]));
  }, 120_000);
});
