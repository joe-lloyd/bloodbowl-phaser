import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import {
  createSimGame,
  grantSimInducements,
  runMatch,
} from "../../src/simulation/runMatch";
import { heuristicCoach } from "../../src/simulation/coaches/heuristic";
import { stateChecksum } from "../../src/headless/checksum";
import {
  type HeadlessCommand,
  type PendingDecision,
} from "../../src/headless/protocol";
import { LockstepSession } from "../../src/network/LockstepSession";
import { createInMemoryTransportPair } from "../../src/network/transport";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
async function settle(...sessions: LockstepSession[]) {
  for (let i = 0; i < 3; i++) {
    await tick();
    for (const session of sessions) await session.whenIdle();
  }
}

type SimGame = ReturnType<typeof createSimGame>;
type Transport = ReturnType<typeof createInMemoryTransportPair>[number];
type Recording = Awaited<ReturnType<typeof runMatch>>;

function sessionFor(game: SimGame, end: Transport, side: "host" | "guest") {
  const [mine, peer] =
    side === "host"
      ? [game.ctx.teams[0].id, game.ctx.teams[1].id]
      : [game.ctx.teams[1].id, game.ctx.teams[0].id];
  return new LockstepSession({
    transport: end,
    game,
    selfId: `${side}-uid`,
    myTeamId: mine,
    peerTeamId: peer,
    hostTeamId: game.ctx.teams[0].id,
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

interface Pair {
  host: LockstepSession;
  guest: LockstepSession;
  guestGame: SimGame;
}

interface Owed {
  decision: Extract<PendingDecision["type"], "block-dice" | "reroll">;
  reply: string;
}

async function replayUntilOwed(
  recording: Recording,
  pair: Pair,
  owed: Owed
): Promise<HeadlessCommand | null> {
  const guestTeam = pair.guestGame.ctx.teams[1].id;
  for (const [index, step] of recording.steps.entries()) {
    await relay(pair.host, pair.guest, step.command);
    await settle(pair.host, pair.guest);
    const pending = pair.guestGame.pendingDecision();
    const following = recording.steps[index + 1]?.command;
    if (
      pending?.type === owed.decision &&
      pending.chooserTeamId === guestTeam &&
      following?.type === owed.reply
    )
      return following;
  }
  return null;
}

describe.each([
  ["block-dice", "choose-block-result", "a block die"],
  ["reroll", "use-reroll", "a re-roll answer"],
] as const)(
  "a page reloaded while its coach owes a %s decision",
  (decision, reply, what) => {
    it(`lets the coach give ${what} after the hello catches it up`, async () => {
      const seed = 5151;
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
      const hostGame = await build();
      const guestGame = await build();
      const [hostEnd, guestEnd] = createInMemoryTransportPair();
      const host = sessionFor(hostGame, hostEnd, "host");
      const guest = sessionFor(guestGame, guestEnd, "guest");

      const answer = await replayUntilOwed(
        recording,
        { host, guest, guestGame },
        { decision, reply }
      );
      expect(answer).not.toBeNull();
      expect(stateChecksum(guestGame)).toBe(stateChecksum(hostGame));

      guest.close();
      const reloaded = await build();
      const after = new LockstepSession({
        transport: guestEnd,
        game: reloaded,
        selfId: "guest-uid",
        myTeamId: reloaded.ctx.teams[1].id,
        peerTeamId: reloaded.ctx.teams[0].id,
        hostTeamId: reloaded.ctx.teams[0].id,
      });
      await after.sendHello();
      await settle(host, after);
      expect(reloaded.pendingDecision()?.type).toBe(decision);

      const picked = await after.run(fixtureValue(answer));
      await settle(host, after);
      expect(picked.reason).toBeUndefined();
      expect(picked.ok).toBe(true);
      expect(reloaded.pendingDecision()).toEqual(hostGame.pendingDecision());
      expect(stateChecksum(hostGame)).toBe(stateChecksum(reloaded));
    }, 120_000);
  }
);
