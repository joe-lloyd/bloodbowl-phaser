import {
  createSimGame,
  grantSimInducements,
  runMatch,
} from "../../src/simulation/runMatch";
import { heuristicCoach } from "../../src/simulation/coaches/heuristic";
import { type HeadlessCommand } from "../../src/headless/protocol";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import { LockstepSession } from "../../src/network/LockstepSession";
import { createInMemoryTransportPair } from "../../src/network/transport";

export const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

export async function settle(...sessions: LockstepSession[]) {
  for (let i = 0; i < 3; i++) {
    await tick();
    for (const session of sessions) await session.whenIdle();
  }
}

export async function relay(
  host: LockstepSession,
  guest: LockstepSession,
  command: HeadlessCommand
) {
  const hostResult = await host.run(command);
  if (!hostResult.ok) await guest.run(command);
}

export async function recordMatch(seed: number) {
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
  return { recording, build };
}

const noop = () => undefined;

export function resyncSessions(host: HeadlessGame, guest: HeadlessGame) {
  let resynced: () => void = noop;
  const done = new Promise<void>((resolve) => {
    resynced = resolve;
  });
  const [hostEnd, guestEnd] = createInMemoryTransportPair();
  const hostSession = new LockstepSession({
    transport: hostEnd,
    game: host,
    selfId: "host",
    myTeamId: host.ctx.teams[0].id,
    peerTeamId: host.ctx.teams[1].id,
    hostTeamId: host.ctx.teams[0].id,
  });
  const guestSession = new LockstepSession({
    transport: guestEnd,
    game: guest,
    selfId: "guest",
    myTeamId: guest.ctx.teams[1].id,
    peerTeamId: guest.ctx.teams[0].id,
    hostTeamId: guest.ctx.teams[0].id,
    onResynced: resynced,
  });
  return { hostSession, guestSession, done };
}
