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

interface StallBoard {
  x: number;
  agility: number;
  opponentTurns: number;
  chaserAt: { x: number; y: number };
  marked: boolean;
}

const leading = ({ x, agility, opponentTurns, chaserAt, marked }: StallBoard) =>
  tacticalGame(
    {
      turn: 5,
      team1Placements: [
        { ...at(0, x, 5), hasBall: true, stats: { MA: 6, AG: agility } },
      ],
      team2Placements: [
        { ...at(0, chaserAt.x, chaserAt.y), stats: { MA: 8 } },
        ...(marked ? [{ ...at(1, x - 1, 5), stats: { MA: 3 } }] : []),
      ],
    },
    { score: [1, 0], opponentTurnsPlayed: opponentTurns }
  );

const far = { x: 3, y: 5 };
const nearEndZone = { x: 13, y: 9 };
const carrierAt = (game: HeadlessGame) =>
  game.ctx.teams[0].players[0]?.gridPosition;

describe("parking the ball to stall", () => {
  const rushAway: StallBoard = {
    x: 12,
    agility: 3,
    opponentTurns: 4,
    chaserAt: far,
    marked: false,
  };

  it("parks on turn 5 when a touchdown now leaves the opponent two turns to reply", async () => {
    const game = leading(rushAway);
    expect(await declarations(game)).toEqual([
      "team1-player-1 move: moves the ball carrier",
    ]);
    expect(carrierAt(game)).toEqual({ x: 18, y: 2 });
    expect(game.ctx.gameService.getState().score["team1"]).toBe(1);
  });

  it("rushes in now when an opponent could blitz every parking square", async () => {
    const [first] = await declarations(
      leading({ ...rushAway, chaserAt: nearEndZone })
    );
    expect(first).toBe("team1-player-1 move: runs in to score (Rush: 2+)");
  });

  it("scores now when he could score with no dice, since a park would face the crowd's 5+", async () => {
    const [first] = await declarations(leading({ ...rushAway, x: 13 }));
    expect(first).toBe("team1-player-1 move: runs in to score");
  });

  it("keeps the ball without acting when his own square is safe, so the crowd never rolls", async () => {
    const game = leading({ ...rushAway, x: 13, chaserAt: { x: 1, y: 5 } });
    expect(await declarations(game)).toEqual([]);
    expect(carrierAt(game)).toEqual({ x: 13, y: 5 });
    expect(game.ctx.gameService.getState().stallingPlayerIds).toBeUndefined();
  });

  const marked: StallBoard = {
    x: 12,
    agility: 2,
    opponentTurns: 5,
    chaserAt: far,
    marked: true,
  };

  it("dodges away on a 2+ to park when that beats a dodge and a rush to score now", async () => {
    const [first] = await declarations(leading(marked));
    expect(first).toBe("team1-player-1 move: moves the ball carrier (Dodge: 2+)");
  });

  it("dodges and runs in now when an opponent could blitz every parking square", async () => {
    const [first] = await declarations(
      leading({ ...marked, chaserAt: nearEndZone })
    );
    expect(first).toBe(
      "team1-player-1 move: runs in to score (Dodge: 2+, Rush: 2+)"
    );
  });
});
