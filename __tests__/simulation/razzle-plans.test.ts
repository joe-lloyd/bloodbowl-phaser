import { describe, expect, it } from "vitest";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import { DesperateMeasure } from "../../src/game/inducements/desperateMeasures";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { game, step } from "./fixtures";

function razzleBoard(turn: number, half2: boolean): HeadlessGame {
  const subject = game({
    turn,
    measures: { team1: [DesperateMeasure.RAZZLE_DAZZLE] },
    team1Placements: [{ playerIndex: 0, x: 8, y: 5, stats: { ST: 4 } }],
    team2Placements: [
      { playerIndex: 0, x: 9, y: 5 },
      { playerIndex: 1, x: 11, y: 7 },
    ],
  });
  subject.ctx.gameService.seedTurnCounts(turn);
  subject.ctx.gameService.getState().turn.isHalf2 = half2;
  return subject;
}

async function declarations(subject: HeadlessGame) {
  const coach = createPlannerCoach();
  const out: string[] = [];
  for (let i = 0; i < 12; i++) {
    const { command } = await step(subject, coach);
    if (command.type === "declare-action")
      out.push(`${command.playerId} ${command.action}${command.razzleDazzle ? " razzle" : ""}`);
    if (out.length === 2) break;
  }
  return out;
}

describe("Razzle-Dazzle", () => {
  it("takes a second action in the last turn of the match", async () => {
    const order = await declarations(razzleBoard(6, true));
    expect(order.slice(0, 2)).toEqual([
      "team1-player-1 block razzle",
      "team1-player-1 blitz",
    ]);
  });

  it("keeps the measure for their carrier in the first turn", async () => {
    const [first] = await declarations(razzleBoard(1, false));
    expect(first).toBe("team1-player-1 block");
  });
});
