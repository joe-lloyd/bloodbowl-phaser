import { describe, expect, it } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import type { PlayerPlacement } from "../../src/types/Scenario";
import { enumerateDecision } from "../../src/simulation/candidates";
import {
  availableActions,
  createPlannerCoach,
} from "../../src/simulation/ai/planner";
import { activations } from "../../src/simulation/ai/activations";
import { readBoard } from "../../src/simulation/ai/board";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { createCoachRng } from "../../src/simulation/rng";
import {
  getMatchInducements,
  holdsMeasure,
} from "../../src/game/inducements/matchInducements";
import { DesperateMeasure } from "../../src/game/inducements/desperateMeasures";

const coach = createPlannerCoach();

function board(placements: PlayerPlacement[], card: boolean): HeadlessGame {
  const game = new HeadlessGame({
    seed: 1,
    scenario: {
      id: "set-piece-plans",
      name: "Set Piece",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 3,
        teamRerolls: { team1: 0, team2: 0 },
        team1Placements: placements,
        team2Placements: [
          { playerIndex: 0, x: 2, y: 1 },
          { playerIndex: 1, x: 2, y: 9 },
        ],
      },
    },
  });
  if (card)
    getMatchInducements(game.ctx.gameService.getState()).measures["team1"] = [
      { measure: DesperateMeasure.SET_PIECE, used: false },
    ];
  return game;
}

async function pick(game: HeadlessGame) {
  const point = await enumerateDecision(game, null);
  const choice = await coach.choose({
    game,
    snapshot: game.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const command = fixtureValue(point.candidates[choice.index]).commands[0];
  return { point, command, note: choice.note };
}

async function answerToOffer(game: HeadlessGame) {
  for (let i = 0; i < 10; i++) {
    const { point, command } = await pick(game);
    if (
      point.pending?.type === "reaction" &&
      point.pending.skill === DesperateMeasure.SET_PIECE
    )
      return { command, result: await game.execute(command) };
    const result = await game.execute(command);
    expect(result.ok, JSON.stringify(command)).toBe(true);
  }
  throw new Error("The Set Piece offer never came");
}

const longShot: PlayerPlacement[] = [
  { playerIndex: 0, x: 13, y: 5, hasBall: true, stats: { MA: 2, PA: 5 } },
  { playerIndex: 1, x: 19, y: 5, stats: { AG: 4 } },
];

const easyQuickPass: PlayerPlacement[] = [
  { playerIndex: 0, x: 13, y: 5, hasBall: true, stats: { MA: 3, PA: 2 } },
  { playerIndex: 1, x: 16, y: 5, stats: { MA: 6, AG: 2 } },
];

const holds = (game: HeadlessGame) =>
  holdsMeasure(
    game.ctx.gameService.getState(),
    "team1",
    DesperateMeasure.SET_PIECE
  );

describe("Set Piece in the planner", () => {
  it("prices a poor thrower's pass at 2+ to throw and 2+ to catch with the card", async () => {
    const game = board(longShot, true);
    const { point, command, note } = await pick(game);
    const thrower = fixtureValue(game.ctx.teams[0].players[0]).id;
    const pass = activations({
      board: readBoard(game, "team1"),
      w: DEFAULT_WEIGHTS,
      available: new Map(
        [...availableActions(point.candidates)].filter(([id]) => id === thrower)
      ),
    }).find((plan) => plan.action === "pass");

    expect([command, note, pass?.value]).toEqual([
      expect.objectContaining({ type: "declare-action", action: "pass" }),
      "throws a pass (Pass: 2+, Catch: 2+)",
      expect.closeTo((25 / 36) * 100 - (11 / 36) * 84 - 2 - 10, 9),
    ]);
  });

  it("does not pass on the same board without the card", async () => {
    const { command, note } = await pick(board(longShot, false));

    expect([command, note]).toEqual([
      expect.objectContaining({ type: "declare-action", action: "move" }),
      "moves the ball carrier",
    ]);
  });

  it("spends the card on the pass it priced with it", async () => {
    const game = board(longShot, true);
    const { command, result } = await answerToOffer(game);

    expect([command, result.ok, holds(game)]).toEqual([
      { type: "use-reaction", accept: true },
      true,
      false,
    ]);
  });

  it("keeps the card for later on an easy Quick pass", async () => {
    const game = board(easyQuickPass, true);
    await game.execute({
      type: "declare-action",
      playerId: "team1-player-1",
      action: "pass",
    });
    const thrown = await pick(game);
    const { command } = await answerToOffer(game);

    expect([thrown.command, thrown.note, command, holds(game)]).toEqual([
      { type: "pass", playerId: "team1-player-1", x: 16, y: 5 },
      "throws a pass (Pass: 2+, Catch: 2+)",
      { type: "use-reaction", accept: false },
      true,
    ]);
  });
});
