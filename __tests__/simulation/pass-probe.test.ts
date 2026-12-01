import { describe, expect, it } from "vitest";
import { halfOptions } from "../../scripts/coach/pass-probe/analysis";
import { compare } from "../../scripts/coach/pass-probe/playouts";
import { passSteps } from "../../scripts/coach/pass-probe/steps";
import { context } from "../../src/simulation/ai/activationContext";
import { activations } from "../../src/simulation/ai/activations";
import { carrierOf, readBoard } from "../../src/simulation/ai/board";
import { availableActions, createPlannerCoach } from "../../src/simulation/ai/planner";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createCoachRng } from "../../src/simulation/rng";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { game } from "./fixtures";

const RECEIVER = { x: 19, y: 5 };

async function passingRoot() {
  const subject = game({
    team1Placements: [
      { playerIndex: 0, x: 14, y: 5, hasBall: true, stats: { MA: 1, PA: 3 } },
      { playerIndex: 1, ...RECEIVER, stats: { MA: 1, AG: 3 } },
    ],
  });
  const us = subject.ctx.teams[0].id;
  const point = await enumerateDecision(subject, null);
  const { index } = await createPlannerCoach().choose({
    game: subject,
    snapshot: subject.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const plans = activations({
    board: readBoard(subject, us),
    w: DEFAULT_WEIGHTS,
    available: availableActions(point.candidates),
  });
  return {
    root: { save: subject.matchSave(), us },
    carrier: fixtureValue(subject.ctx.teams[0].players[0]).id,
    planner: { index, plan: plans.find((plan) => plan.action === "pass") },
    endTurn: { index: point.candidates.findIndex((c) => c.kind === "end-turn"), plan: undefined },
    chosen: fixtureValue(point.candidates[index]).commands[0],
  };
}

describe("pass probe playouts", () => {
  it("plays a sample's forced line on the same dice as the planner's line", async () => {
    const { root, planner, chosen } = await passingRoot();
    expect(chosen).toMatchObject({ type: "declare-action", action: "pass" });
    const results = await compare({ root, baseline: planner, options: [[]], samples: 6, seed: 11 });
    expect(results).toEqual([{ diff: 0, se: 0, ran: 0 }]);
  });

  it("gives each sample its own dice", async () => {
    const { root, carrier, endTurn } = await passingRoot();
    const [forced] = await compare({
      root,
      baseline: endTurn,
      options: [passSteps(carrier, RECEIVER)],
      samples: 6,
      seed: 11,
    });
    expect(forced?.ran).toBe(1);
    expect(forced?.se).toBeGreaterThan(0);
  });
});

async function lastTurnOptions(mate: { x: number; y: number }) {
  const subject = game({
    team1Placements: [
      { playerIndex: 0, x: 15, y: 5, hasBall: true, stats: { MA: 1 } },
      { playerIndex: 1, ...mate },
    ],
  });
  const acted = fixtureValue(subject.ctx.teams[0].players[1]).id;
  subject.ctx.gameService.getState().turn.activatedPlayerIds.add(acted);
  const point = await enumerateDecision(subject, null);
  const board = readBoard(subject, subject.ctx.teams[0].id);
  const c = context({ board, w: DEFAULT_WEIGHTS, available: availableActions(point.candidates) });
  return halfOptions(c, fixtureValue(carrierOf(board)));
}

describe("pass probe last turns", () => {
  it("counts a hand-off to an end-zone catcher who has already acted", async () => {
    expect(await lastTurnOptions({ x: 19, y: 5 })).toEqual({ run: false, handoff: true, pass: true, deep: false });
  });

  it("does not count a catcher who has acted short of the end zone", async () => {
    expect(await lastTurnOptions({ x: 17, y: 2 })).toEqual({ run: false, handoff: false, pass: false, deep: false });
  });
});
