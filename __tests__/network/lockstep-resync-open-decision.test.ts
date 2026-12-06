import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import {
  createSimGame,
  grantSimInducements,
  runMatch,
} from "../../src/simulation/runMatch";
import { heuristicCoach } from "../../src/simulation/coaches/heuristic";
import { stateChecksum } from "../../src/headless/checksum";
import { LockstepSession } from "../../src/network/LockstepSession";
import { createInMemoryTransportPair } from "../../src/network/transport";
import { type HeadlessCommand } from "../../src/headless/protocol";
import { RosterName } from "../../src/types/Team";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
async function settle(...sessions: LockstepSession[]) {
  for (let i = 0; i < 5; i++) {
    await tick();
    for (const session of sessions) await session.whenIdle();
  }
}

const SEEDS = [5150, 5151, 5152, 5153];
const OPTIONAL_INDUCEMENT_SEED = 7009;

type SimGame = ReturnType<typeof createSimGame>;
type Transport = ReturnType<typeof createInMemoryTransportPair>[number];
type Side = "host" | "guest";

interface SideOptions {
  game: SimGame;
  end: Transport;
  side: Side;
  onDesync?: (detail: string) => void;
}

function sideSession({ game, end, side, onDesync }: SideOptions) {
  return new LockstepSession({
    transport: end,
    game,
    selfId: `${side}-uid`,
    myTeamId: side === "host" ? game.ctx.teams[0].id : game.ctx.teams[1].id,
    peerTeamId: side === "host" ? game.ctx.teams[1].id : game.ctx.teams[0].id,
    hostTeamId: game.ctx.teams[0].id,
    ...(onDesync !== undefined && { onDesync: onDesync }),
  });
}

async function relay(
  host: LockstepSession,
  guest: LockstepSession,
  command: HeadlessCommand
) {
  const hostResult = await host.run(command);
  if (!hostResult.ok) await guest.run(command);
}

function sessionOfTeam(
  game: SimGame,
  teamId: string | undefined,
  sessions: { host: LockstepSession; guest: LockstepSession }
) {
  return teamId === game.ctx.teams[0].id ? sessions.host : sessions.guest;
}

const buildOptionalInducementGame = async () => {
  const game = createSimGame(
    OPTIONAL_INDUCEMENT_SEED,
    [RosterName.HUMAN, RosterName.ORC],
    3
  );
  await grantSimInducements(game);
  return game;
};

function rerollChooser(game: SimGame): string | undefined {
  const decision = game.pendingDecision();
  return decision?.type === "reroll" ? decision.chooserTeamId : undefined;
}

function optionalInducementChooser(game: SimGame): string | undefined {
  const pending = game.pendingDecision();
  return pending?.type === "inducement-choice" && pending.optional
    ? pending.chooserTeamId
    : undefined;
}

function divergeScore(game: SimGame) {
  const { score } = game.ctx.gameService.getState();
  score[game.ctx.teams[0].id] = (score[game.ctx.teams[0].id] ?? 0) + 7;
}

async function playUntilOwed(decision: string, reply: string) {
  for (const seed of SEEDS) {
    const recording = await runMatch({
      seed,
      rosters: [RosterName.HUMAN, RosterName.ORC],
      coaches: [heuristicCoach, heuristicCoach],
    });
    const stop =
      recording.steps.findIndex(
        (step) => step.ok && step.command.type === reply
      ) - 1;
    if (stop < 0) continue;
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
    return { recording, stop, build };
  }
  throw new Error(`no seed reaches ${decision}`);
}

describe.each([
  ["reroll", "use-reroll"],
  ["reaction", "use-reaction"],
] as const)("a full resync while a %s is open", (decision, reply) => {
  it("lets the coach answer, and the match carries on in step", async () => {
    const { recording, stop, build } = await playUntilOwed(decision, reply);
    const hostGame = await build();
    const guestGame = await build();
    const [hostEnd, guestEnd] = createInMemoryTransportPair();
    const desyncs: string[] = [];
    const onDesync = (side: Side) => (detail: string) => {
      desyncs.push(`${side}: ${detail}`);
    };
    const host = sideSession({
      game: hostGame,
      end: hostEnd,
      side: "host",
      onDesync: onDesync("host"),
    });
    const guest = sideSession({
      game: guestGame,
      end: guestEnd,
      side: "guest",
      onDesync: onDesync("guest"),
    });
    const play = async (command: HeadlessCommand) => {
      await relay(host, guest, command);
      await settle(host, guest);
    };

    const prefix = recording.steps.slice(0, stop + 1);
    for (const step of prefix) {
      await play(step.command);
    }
    expect(hostGame.pendingDecision()?.type).toBe(decision);

    const honest = stateChecksum(hostGame);
    for (const [game, side] of [
      [guestGame, guest],
      [hostGame, host],
    ] as const) {
      divergeScore(game);
      expect(stateChecksum(game)).not.toBe(honest);
      await side.requestResync();
      await settle(host, guest);
      expect(stateChecksum(game)).toBe(honest);
      expect(game.pendingDecision()?.type).toBe(decision);
      expect(guest.appliedCommands()).toBe(host.appliedCommands());
    }

    const suffix = recording.steps.slice(stop + 1, stop + 25);
    for (const step of suffix) {
      await play(step.command);
    }
    expect(guest.appliedCommands()).toBe(host.appliedCommands());
    expect(guest.appliedCommands()).toBeGreaterThan(stop + 1);
    expect(stateChecksum(guestGame)).toBe(stateChecksum(hostGame));
    expect(desyncs).toEqual([]);
  }, 120_000);
});

describe("a full resync while a pre-match inducement choice is open", () => {
  it("leaves the choice answerable when both engines already agree", async () => {
    const hostGame = await buildOptionalInducementGame();
    const chooser = fixtureValue(optionalInducementChooser(hostGame));
    const guestGame = await buildOptionalInducementGame();
    const [hostEnd, guestEnd] = createInMemoryTransportPair();
    const host = sideSession({ game: hostGame, end: hostEnd, side: "host" });
    const guest = sideSession({ game: guestGame, end: guestEnd, side: "guest" });
    await guest.requestResync();
    await settle(host, guest);

    const owner = sessionOfTeam(hostGame, chooser, { host, guest });
    const answered = await owner.run({ type: "choose-inducement" });
    await settle(host, guest);
    expect(answered.reason).toBeUndefined();
    expect(answered.ok).toBe(true);
    expect(stateChecksum(guestGame)).toBe(stateChecksum(hostGame));
  }, 120_000);
});

describe("a full resync onto a page with nothing paused", () => {
  it("rebuilds the open re-roll, and the coach can answer it", async () => {
    const { recording, stop, build } = await playUntilOwed(
      "reroll",
      "use-reroll"
    );
    const hostGame = await build();
    const guestGame = await build();
    const [hostEnd, guestEnd] = createInMemoryTransportPair();
    const host = sideSession({ game: hostGame, end: hostEnd, side: "host" });
    const guest = sideSession({ game: guestGame, end: guestEnd, side: "guest" });
    const steps = recording.steps;
    const prefix = steps.slice(0, stop + 1);
    for (const step of prefix) {
      await relay(host, guest, step.command);
      await settle(host, guest);
    }
    const owner = rerollChooser(hostGame);

    guest.close();
    const freshGame = await build();
    const { score } = freshGame.ctx.gameService.getState();
    score[freshGame.ctx.teams[0].id] = 7;
    const fresh = sideSession({ game: freshGame, end: guestEnd, side: "guest" });
    await fresh.sendHello();
    await settle(host, fresh);
    expect(stateChecksum(freshGame)).toBe(stateChecksum(hostGame));
    expect(freshGame.pendingDecision()?.type).toBe("reroll");

    const answerer = sessionOfTeam(hostGame, owner, { host, guest: fresh });
    const answered = await answerer.run(fixtureValue(steps[stop + 1]).command);
    await settle(host, fresh);
    expect(answered.reason).toBeUndefined();
    expect(answered.ok).toBe(true);
    expect(stateChecksum(freshGame)).toBe(stateChecksum(hostGame));
  }, 120_000);
});

describe("a hello from a page on another protocol version", () => {
  it("ends the session, so nothing of theirs reaches the engine", async () => {
    const game = createSimGame(5150, [RosterName.HUMAN, RosterName.ORC], 3);
    const [mine, theirs] = createInMemoryTransportPair();
    const heard: string[] = [];
    const answers: string[] = [];
    const session = new LockstepSession({
      transport: mine,
      game,
      selfId: "host-uid",
      myTeamId: game.ctx.teams[0].id,
      peerTeamId: game.ctx.teams[1].id,
      hostTeamId: game.ctx.teams[0].id,
      onHello: (payload) => { heard.push(String(payload.protocolVersion)); },
    });
    theirs.subscribe((envelope) => { answers.push(envelope.kind); });
    const before = stateChecksum(game);

    await theirs.send({
      kind: "hello",
      seq: 1,
      from: "old-uid",
      ts: 1,
      payload: { protocolVersion: 1, applied: 0, checksum: "old" },
    });
    await settle(session);
    await theirs.send({
      kind: "resync",
      seq: 2,
      from: "old-uid",
      ts: 2,
      payload: {} as never,
    });
    await settle(session);

    expect(heard).toEqual(["1"]);
    expect(answers).toEqual([]);
    expect(stateChecksum(game)).toBe(before);
  });
});
