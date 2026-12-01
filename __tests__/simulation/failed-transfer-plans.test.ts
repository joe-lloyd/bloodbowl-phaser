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
import { context } from "../../src/simulation/ai/activationContext";
import {
  handoffActivations,
  passActivations,
} from "../../src/simulation/ai/ballActivations";
import { readBoard } from "../../src/simulation/ai/board";
import { DEFAULT_WEIGHTS, type Weights } from "../../src/simulation/ai/weights";
import { createCoachRng } from "../../src/simulation/rng";
import { fieldPlayer } from "./fixtures";

function board(
  team1Placements: PlayerPlacement[],
  team2Placements: PlayerPlacement[]
): HeadlessGame {
  return new HeadlessGame({
    seed: 1,
    scenario: {
      id: "failed-transfer-plans",
      name: "Failed transfers",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 3,
        teamRerolls: { team1: 0, team2: 0 },
        team1Placements,
        team2Placements,
      },
    },
  });
}

async function settled(game: HeadlessGame): Promise<HeadlessGame> {
  const playerId = "team1-player-2";
  await game.execute({ type: "declare-action", playerId, action: "move" });
  await game.execute({ type: "end-activation", playerId });
  return game;
}

async function pick(game: HeadlessGame, weights: Weights = DEFAULT_WEIGHTS) {
  const point = await enumerateDecision(game, null);
  const choice = await createPlannerCoach({ weights }).choose({
    game,
    snapshot: game.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const command = fixtureValue(point.candidates[choice.index]).commands[0];
  const c = context({
    board: readBoard(game, "team1"),
    w: weights,
    available: availableActions(point.candidates),
  });
  const carrier = fieldPlayer(game.ctx.teams[0].players[0]);
  const price = {
    pass: passActivations(c, carrier)[0]?.value,
    handoff: handoffActivations(c, carrier)[0]?.value,
  };
  return { command, note: choice.note, price };
}

const farAway: PlayerPlacement[] = [
  { playerIndex: 0, x: 1, y: 1 },
  { playerIndex: 1, x: 1, y: 9 },
];

const besideTheEndZone: PlayerPlacement[] = [
  { playerIndex: 0, x: 17, y: 3 },
  { playerIndex: 1, x: 17, y: 7 },
];

const throwerAndCatcher: PlayerPlacement[] = [
  { playerIndex: 0, x: 14, y: 5, hasBall: true, stats: { MA: 2, PA: 4 } },
  { playerIndex: 1, x: 19, y: 5, stats: { AG: 2 } },
];

const carrierAndRunner: PlayerPlacement[] = [
  { playerIndex: 0, x: 12, y: 5, hasBall: true, stats: { MA: 1 } },
  { playerIndex: 1, x: 13, y: 5, stats: { MA: 5, AG: 4 } },
];

const runnerWhoCanScore: PlayerPlacement[] = [
  { playerIndex: 0, x: 14, y: 5, hasBall: true, stats: { MA: 4, PA: 4 } },
  { playerIndex: 1, x: 19, y: 5, stats: { AG: 2 } },
];

const throws = {
  type: "declare-action",
  playerId: "team1-player-1",
  action: "pass",
};
const movesTheCarrier = { ...throws, action: "move" };

describe("a failed pass or hand-off in the planner", () => {
  it("passes when no opponent can reach the dropped ball, where the 84-point failure moved the carrier", async () => {
    const { command, note, price } = await pick(
      await settled(board(throwerAndCatcher, farAway))
    );

    expect([command, note, price.pass]).toEqual([
      throws,
      "throws a pass (Pass: 4+, Catch: 2+)",
      expect.closeTo((5 / 12) * 100 - (7 / 12) * 12 - 2, 9),
    ]);
  });

  it("still moves the carrier when a missed catch drops the ball beside two opponents", async () => {
    const { command, note } = await pick(
      await settled(board(throwerAndCatcher, besideTheEndZone))
    );

    expect([command, note]).toEqual([
      movesTheCarrier,
      "moves the ball carrier",
    ]);
  });

  it("hands off to a runner who rushes in to score, and keeps the runner's fall priced", async () => {
    const { command, note, price } = await pick(
      board(carrierAndRunner, farAway)
    );
    const turnover = 18;
    const runnerFalls = DEFAULT_WEIGHTS.ownDown + DEFAULT_WEIGHTS.ballLoss;

    expect([command, note, price.handoff]).toEqual([
      { ...throws, action: "handoff" },
      "hands off (Catch: 4+)",
      expect.closeTo(
        (5 / 12) * 100 - (7 / 12) * turnover - (1 / 12) * runnerFalls - 1,
        9
      ),
    ]);
  });

  it("still runs in when the carrier can score himself", async () => {
    const { command, note } = await pick(
      await settled(board(runnerWhoCanScore, farAway))
    );

    expect([command, note]).toEqual([
      movesTheCarrier,
      "runs in to score (Rush: 2+)",
    ]);
  });

  it("charges the whole ball loss again at a transferLoss of 1", async () => {
    const flat = { ...DEFAULT_WEIGHTS, transferLoss: 1 };
    const { command, price } = await pick(
      await settled(board(throwerAndCatcher, farAway)),
      flat
    );
    const failure = 12 + DEFAULT_WEIGHTS.ballLoss;

    expect([command, price.pass]).toEqual([
      movesTheCarrier,
      expect.closeTo((5 / 12) * 100 - (7 / 12) * failure - 2, 9),
    ]);
  });
});
