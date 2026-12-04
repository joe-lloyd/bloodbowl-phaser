import { describe, expect, it } from "vitest";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { PlayerPlacement } from "../../src/types/Scenario";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import {
  coachStep,
  tacticalGame,
} from "../../scripts/coach/policy-lab/fixtures";

const at = (playerIndex: number, x: number, y: number): PlayerPlacement => ({
  playerIndex,
  x,
  y,
});

async function declarations(game: HeadlessGame): Promise<string[]> {
  const coach = createPlannerCoach();
  const out: string[] = [];
  for (let i = 0; i < 60 && game.snapshot().activeTeamId === "team1"; i++) {
    const { command, note } = await coachStep(game, coach);
    if (command.type === "declare-action")
      out.push(`${command.playerId} ${command.action}: ${note ?? ""}`);
    else if (command.type === "end-turn") break;
  }
  return out;
}

const markedPasser = (turn: number) =>
  tacticalGame(
    {
      turn,
      team1Placements: [
        { ...at(0, 5, 5), hasBall: true, stats: { MA: 6, PA: 3, AG: 3 } },
        { ...at(1, 19, 5), stats: { MA: 1, AG: 3 } },
      ],
      team2Placements: [at(0, 4, 4), at(1, 4, 6)],
    },
    { opponentTurnsPlayed: turn }
  );

describe("where a passer may throw from", () => {
  it("dodges clear and throws on the last turn, when that is the only score", async () => {
    const [first] = await declarations(markedPasser(6));
    expect(first).toBe(
      "team1-player-1 pass: throws a pass (Dodge: 3+, Rush: 2+, Rush: 2+, Pass: 4+, Catch: 3+)"
    );
  });

  it("keeps the ball on turn 2 with the score level", async () => {
    const order = await declarations(markedPasser(2));
    expect(order.some((d) => d.includes(" pass:"))).toBe(false);
  });
});
