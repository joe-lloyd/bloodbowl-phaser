import { z } from "zod";
import { describe, expect, it } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type CommandResponse } from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";

const LANDS_15_5_BOUNCES_16_4 = 32;
const LANDS_14_5_DROPPED_TO_15_5 = 171;
const LANDS_15_0_BOUNCES_OUT = 53;
const LANDS_13_5_CAUGHT = 42;

interface Square {
  x: number;
  y: number;
}

interface Board {
  mates?: Square[];
  opponents: Square[];
}

async function punt(seed: number, { mates = [], opponents }: Board) {
  const game = new HeadlessGame({
    seed,
    scenario: {
      id: "punt-turnover",
      name: "Punt Turnover",
      description: "",
      setup: {
        team1Placements: [
          { playerIndex: 0, x: 10, y: 5, skills: [SkillType.PUNT] },
          ...mates.map((at, i) => ({ playerIndex: i + 1, ...at })),
        ],
        team2Placements: opponents.map((at, i) => ({ playerIndex: i, ...at })),
        ballPosition: { x: 10, y: 5 },
        activeTeam: "team1",
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        teamRerolls: { team1: 0, team2: 0 },
      },
    },
  });
  const punter = fixtureValue(game.ctx.teams[0].players[0]).id;
  await game.execute({ type: "declare-action", playerId: punter, action: "punt" });
  return game.execute({ type: "punt", playerId: punter, x: 1, y: 0 });
}

const dice = (response: CommandResponse) =>
  response.events
    .filter((e) => e.name === "diceRoll")
    .map((e) => z.object({ rollType: z.string() }).parse(e.data).rollType);

const turnovers = (response: CommandResponse) =>
  response.events
    .filter((e) => e.name === "ui:logEntry")
    .map((e) => z.object({ headline: z.string(), detail: z.string() }).parse(e.data))
    .filter((entry) => entry.headline === "TURNOVER")
    .map((entry) => entry.detail);

describe("Punt Turnover after the whole Punt resolves", () => {
  it("is a Turnover when the ball bounces into an opponent's hands", async () => {
    const response = await punt(LANDS_15_5_BOUNCES_16_4, {
      opponents: [{ x: 16, y: 4 }],
    });

    expect(dice(response)).toEqual([
      "Punt Direction",
      "Punt Distance",
      "Bounce Direction",
      "Catch (Human Lineman #1)",
    ]);
    expect(response.snapshot.ballPosition).toEqual({ x: 16, y: 4 });
    expect(turnovers(response)).toEqual([
      "Human Lineman #1: Opposition caught the Punt",
    ]);
  });

  it("is a Turnover when a team-mate drops the ball and an opponent catches the bounce", async () => {
    const response = await punt(LANDS_14_5_DROPPED_TO_15_5, {
      mates: [{ x: 14, y: 5 }],
      opponents: [{ x: 15, y: 5 }],
    });

    expect(dice(response)).toEqual([
      "Punt Direction",
      "Punt Distance",
      "Catch (Human Lineman #2)",
      "Bounce Direction",
      "Catch (Human Lineman #1)",
    ]);
    expect(response.snapshot.ballPosition).toEqual({ x: 15, y: 5 });
    expect(turnovers(response)).toEqual([
      "Human Lineman #1: Opposition caught the Punt",
    ]);
  });

  it("is a Turnover when the ball bounces into the crowd", async () => {
    const response = await punt(LANDS_15_0_BOUNCES_OUT, {
      opponents: [{ x: 1, y: 9 }],
    });

    expect(dice(response).slice(0, 4)).toEqual([
      "Punt Direction",
      "Punt Distance",
      "Bounce Direction",
      "Throw-in Direction",
    ]);
    expect(turnovers(response)).toEqual([
      "Human Lineman #1: Punt entered the crowd",
    ]);
  });

  it("leaves a ball at rest on the ground without a Turnover", async () => {
    const response = await punt(LANDS_15_5_BOUNCES_16_4, {
      opponents: [{ x: 1, y: 9 }],
    });

    expect(response.snapshot.ballPosition).toEqual({ x: 16, y: 4 });
    expect(turnovers(response)).toEqual([]);
  });

  it("is a Turnover when an opponent catches the ball where it lands", async () => {
    const response = await punt(LANDS_13_5_CAUGHT, {
      opponents: [{ x: 13, y: 5 }],
    });

    expect(response.snapshot.ballPosition).toEqual({ x: 13, y: 5 });
    expect(turnovers(response)).toEqual([
      "Human Lineman #1: Opposition caught the Punt",
    ]);
  });
});
