import { expect, it } from "vitest";
import type { GameFork } from "../../src/headless/HeadlessGame";
import { handOverScore } from "../../src/simulation/ai/evaluate";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { scorePlayout } from "../../src/simulation/ai/search";
import type { Coach } from "../../src/simulation/coach";
import { rostersFor } from "../../src/simulation/commands/fourSeat";
import { runFourSeatMatch } from "../../src/simulation/fourSeat";
import { GamePhase } from "../../src/types/GameState";

interface Declaration {
  root: GameFork;
  us: string;
  index: number;
}

function capturingCoach(found: Declaration[]): Coach {
  const planner = createPlannerCoach();
  return {
    name: "capturing",
    async choose(context) {
      const { game, point } = context;
      const index = point.candidates.findIndex(({ label }) => label.endsWith("declares move"));
      const declaring = point.phase === GamePhase.PLAY && !point.pending && index !== -1;
      if (declaring && found.length === 0)
        found.push({ root: { save: game.matchSave(), since: [] }, us: point.teamId, index });
      return planner.choose(context);
    },
  };
}

async function firstDeclaration(seed: number): Promise<Declaration> {
  const found: Declaration[] = [];
  const coach = capturingCoach(found);
  await runFourSeatMatch({ seed, rosters: rostersFor(seed), coaches: [coach, coach, coach, coach], maxCommands: 200 });
  const [first] = found;
  if (!first) throw new Error("no move declaration within 200 commands");
  return first;
}

it("ends a Deathbowl playout with the hand-over score when our turn passes to the next rival", async () => {
  const declaration = await firstDeclaration(11);
  const scored: (number | null)[] = [];
  const handOver = (board: Parameters<typeof handOverScore>[0]) => {
    const value = handOverScore(board);
    scored.push(value);
    return value;
  };
  const score = await scorePlayout({ ...declaration, seed: 5, cut: { handOver } });
  expect(scored).toHaveLength(1);
  expect(score).toBe(scored[0]);
}, 30_000);
