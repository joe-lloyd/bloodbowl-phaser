import { expect, it } from "vitest";
import { parseMatchSave } from "../../src/boundary/matchSave";
import { readBoard } from "../../src/simulation/ai/board";
import { features } from "../../src/simulation/ai/evaluate";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import type { Coach } from "../../src/simulation/coach";
import { rostersFor } from "../../src/simulation/commands/fourSeat";
import { runFourSeatMatch } from "../../src/simulation/fourSeat";
import { GamePhase } from "../../src/types/GameState";
import { boardLine, pack, rebuild, unpack } from "../../scripts/coach/value-net/boards";

interface Logged {
  saves: string[];
  lines: string[];
  features: Record<string, number>[];
}

function recordingCoach(logged: Logged): Coach {
  const planner = createPlannerCoach();
  return {
    name: "recording",
    async choose(context) {
      const { game, point } = context;
      if (point.phase === GamePhase.PLAY && !point.pending) {
        const board = readBoard(game, point.teamId);
        logged.saves.push(JSON.stringify(game.matchSave()));
        logged.lines.push(boardLine(board, logged.lines.length));
        logged.features.push(features(board));
      }
      return planner.choose(context);
    },
  };
}

it("rebuilds a stored four-seat board to the features it was logged with", async () => {
  const logged: Logged = { saves: [], lines: [], features: [] };
  const coach = recordingCoach(logged);
  await runFourSeatMatch({ seed: 7, rosters: rostersFor(7), coaches: [coach, coach, coach, coach], maxCommands: 200 });
  const base = parseMatchSave(logged.saves[0]);
  const rebuilt = unpack(pack(logged.lines)).map((line) => features(rebuild(base, line).board));
  expect(logged.lines.length).toBeGreaterThan(20);
  expect(rebuilt).toEqual(logged.features);
}, 30_000);
