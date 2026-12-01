import { describe, expect, it } from "vitest";
import {
  coachStep,
  tacticalGame,
} from "../../scripts/coach/policy-lab/fixtures";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import { PlayerStatus } from "../../src/types/Player";
import type { PlayerPlacement } from "../../src/types/Scenario";
import { SkillType } from "../../src/types/Skills";

const board = (turn: number, placements: PlayerPlacement[]) =>
  tacticalGame(
    { turn, team1Placements: placements },
    { opponentTurnsPlayed: 6 }
  );

async function stepsUntilPass(game: HeadlessGame) {
  const coach = createPlannerCoach();
  const steps = [];
  for (let i = 0; i < 16; i++) {
    const step = await coachStep(game, coach);
    steps.push(step);
    if (step.command.type === "pass") break;
  }
  return steps;
}

const proneReceiver: PlayerPlacement[] = [
  { playerIndex: 0, x: 6, y: 5, hasBall: true, stats: { MA: 1, PA: 2 } },
  {
    playerIndex: 1,
    x: 15,
    y: 5,
    status: PlayerStatus.PRONE,
    stats: { MA: 6, AG: 3 },
  },
];

const hailMary: PlayerPlacement[] = [
  {
    playerIndex: 0,
    x: 3,
    y: 5,
    hasBall: true,
    stats: { MA: 1, PA: 2 },
    skills: [SkillType.HAIL_MARY_PASS, SkillType.PASS],
  },
  { playerIndex: 1, x: 19, y: 5, stats: { MA: 6, AG: 2 } },
];

const deepRunner: PlayerPlacement[] = [
  {
    playerIndex: 0,
    x: 1,
    y: 5,
    hasBall: true,
    stats: { MA: 5, PA: 2 },
    skills: [SkillType.PASS],
  },
  { playerIndex: 1, x: 11, y: 5, stats: { MA: 6, AG: 2 } },
];

describe("the last turns of a half", () => {
  it("rushes a receiver into the end zone on the last turn and throws him a Long Bomb", async () => {
    const steps = await stepsUntilPass(board(6, proneReceiver));
    expect(steps[0]).toEqual({
      command: {
        type: "declare-action",
        playerId: "team1-player-2",
        action: "move",
      },
      note: "moves to deep (Rush: 2+)",
    });
    expect(steps.slice(-3)).toEqual([
      {
        command: {
          type: "declare-action",
          playerId: "team1-player-1",
          action: "pass",
        },
        note: "throws a pass (Pass: 5+, Catch: 3+)",
      },
      {
        command: {
          type: "move",
          playerId: "team1-player-1",
          path: [{ x: 7, y: 4 }],
        },
        note: "throws a pass (Pass: 5+, Catch: 3+)",
      },
      {
        command: { type: "pass", playerId: "team1-player-1", x: 19, y: 1 },
        note: "throws a pass (Pass: 5+, Catch: 3+)",
      },
    ]);
  });

  it("throws a Hail Mary Pass on the last turn when nothing else can reach the end zone", async () => {
    const steps = await stepsUntilPass(board(6, hailMary));
    expect(steps.map((step) => step.command)).toEqual([
      { type: "declare-action", playerId: "team1-player-1", action: "pass" },
      {
        type: "pass",
        playerId: "team1-player-1",
        x: 19,
        y: 5,
        hailMary: true,
      },
    ]);
    expect(steps[0]?.note).toBe(
      "throws a Hail Mary Pass (Pass: 5+, Catch: 2+)"
    );
  });

  it.each([3, 5])(
    "keeps the ball on turn %i of the Hail Mary board and brings the receiver back",
    async (turn) => {
      const first = await coachStep(
        board(turn, hailMary),
        createPlannerCoach()
      );
      expect(first).toEqual({
        command: {
          type: "declare-action",
          playerId: "team1-player-2",
          action: "move",
        },
        note: "moves to deep",
      });
    }
  );

  it("still walks a carrier in who can reach the end zone himself", async () => {
    const first = await coachStep(
      board(6, [
        { playerIndex: 0, x: 14, y: 5, hasBall: true, stats: { MA: 6 } },
        ...proneReceiver.slice(1),
      ]),
      createPlannerCoach()
    );
    expect(first).toEqual({
      command: {
        type: "declare-action",
        playerId: "team1-player-1",
        action: "move",
      },
      note: "runs in to score",
    });
  });

  it("rushes a receiver next to the end zone with one turn left for next turn's pass", async () => {
    const game = board(5, deepRunner);
    const coach = createPlannerCoach();
    expect(await coachStep(game, coach)).toEqual({
      command: {
        type: "declare-action",
        playerId: "team1-player-2",
        action: "move",
      },
      note: "moves to deep (Rush: 2+)",
    });
    for (let i = 0; i < 8 && game.ctx.gameService.getState().activePlayer; i++)
      await coachStep(game, coach);
    expect(game.ctx.teams[0].players[1]?.gridPosition).toEqual({ x: 18, y: 1 });
  });

  it("still sets the receiver up with one turn left after the carrier has acted", async () => {
    const game = board(5, deepRunner);
    game.ctx.gameService
      .getState()
      .turn.activatedPlayerIds.add("team1-player-1");
    expect(await coachStep(game, createPlannerCoach())).toEqual({
      command: {
        type: "declare-action",
        playerId: "team1-player-2",
        action: "move",
      },
      note: "moves to deep (Rush: 2+)",
    });
  });

  it("moves the carrier instead with three turns left", async () => {
    const first = await coachStep(board(3, deepRunner), createPlannerCoach());
    expect(first).toEqual({
      command: {
        type: "declare-action",
        playerId: "team1-player-1",
        action: "move",
      },
      note: "moves the ball carrier",
    });
  });
});
