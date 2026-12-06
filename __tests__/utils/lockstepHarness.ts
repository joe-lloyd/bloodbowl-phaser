import {
  createSimGame,
  grantSimInducements,
  runMatch,
} from "../../src/simulation/runMatch";
import { heuristicCoach } from "../../src/simulation/coaches/heuristic";
import { type HeadlessCommand } from "../../src/headless/protocol";
import { type LockstepSession } from "../../src/network/LockstepSession";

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
