import { describe, expect, it } from "vitest";
import { halfOptions } from "../../scripts/coach/pass-probe/analysis";
import { emptyLog, type PassChance } from "../../scripts/coach/pass-probe/observations";
import { compare, type Step } from "../../scripts/coach/pass-probe/playouts";
import { createProbe } from "../../scripts/coach/pass-probe/probe";
import { tallyAll } from "../../scripts/coach/pass-probe/tally";
import { passSteps } from "../../scripts/coach/pass-probe/steps";
import { context } from "../../src/simulation/ai/activationContext";
import { activations } from "../../src/simulation/ai/activations";
import { carrierOf, readBoard } from "../../src/simulation/ai/board";
import { availableActions, createPlannerCoach } from "../../src/simulation/ai/planner";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { enumerateDecision } from "../../src/simulation/candidates";
import { type Coach } from "../../src/simulation/coach";
import { createCoachRng } from "../../src/simulation/rng";
import { emptyUsage } from "../../src/simulation/telemetry";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { type HeadlessGame } from "../../src/headless/HeadlessGame";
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

const scripted = (picks: Step[]): Coach => ({
  name: "scripted",
  choose: ({ point }) => {
    const pick = picks.shift();
    return Promise.resolve({ index: point.candidates.findIndex((c) => pick?.(c) === true) });
  },
});

async function playThrough(subject: HeadlessGame, coach: Coach, decisions: number): Promise<void> {
  for (let n = 0; n < decisions; n++) {
    const point = await enumerateDecision(subject, null);
    const { index } = await coach.choose({ game: subject, snapshot: subject.snapshot(), point, rng: createCoachRng(1) });
    const { commands } = fixtureValue(point.candidates[index]);
    for (const command of commands) await subject.execute(command);
  }
}

const declares = (playerId: string): Step => (c) =>
  c.commands[0].type === "declare-action" && c.commands[0].playerId === playerId && c.commands[0].action === "move";

const stepsTo = (x: number, y: number): Step => (c) =>
  c.commands[0].type === "move" && c.commands[0].path.at(-1)?.x === x && c.commands[0].path.at(-1)?.y === y;

const isKind = (kind: string): Step => (c) => c.kind === kind;

describe("pass probe rush threats", () => {
  it("records a Rush oracle with the carrier it sampled", async () => {
    const subject = game({
      team1Placements: [
        { playerIndex: 0, x: 5, y: 8, hasBall: true, stats: { MA: 6 } },
        { playerIndex: 1, x: 4, y: 1, stats: { MA: 6 } },
      ],
      team2Placements: [{ playerIndex: 0, x: 1, y: 10 }],
    });
    const carrier = fixtureValue(subject.ctx.teams[0].players[0]).id;
    const log = emptyLog("Human");
    const moves = [6, 7, 8, 9, 10, 11].map((x) => stepsTo(x, 8));
    const picks = [declares(carrier), ...moves, isKind("end-activation"), isKind("end-turn")];
    const probe = createProbe(scripted(picks), log, { samples: 1, hard: false, seed: 1 });
    await playThrough(subject, probe, picks.length);
    expect(log.rushChances).toMatchObject([
      { turnsLeft: 0, rushes: 1, chance: 5 / 6, carrierThreat: true, took: false, oracle: { se: 0, ran: 1 } },
    ]);
  });
});

const lastTurnChance = (turn: string): PassChance => ({
  turn,
  turnsLeft: 0,
  carrierGoal: 6,
  receivers: 1,
  scoringReceivers: 1,
  reason: "below-zero",
  gap: 4,
  standard: "carrier",
  shortlistPass: false,
  hard: null,
  oracle: { diff: 0.5, se: 0.1, ran: 1, band: 1, ahead: 6, canScore: true },
});

const matchOf = (chances: PassChance[], compared: boolean) => ({
  gameType: "sevens",
  seed: 1,
  completed: true,
  compared,
  teams: [{ log: { ...emptyLog("Elven Union"), passChances: chances }, telemetry: { ...emptyUsage(), held: [], actions: {} } }],
});

const tallyOf = (chances: PassChance[]) =>
  tallyAll([matchOf(chances, true)], null).get("sevens")?.get("Elven Union")?.counts;

describe("pass probe tally", () => {
  it("keeps the last turns of both halves apart", () => {
    const counts = tallyOf([lastTurnChance("team1/6/false/false"), lastTurnChance("team1/6/true/false")]);
    expect(counts).toMatchObject({ real: 2, realTurns: 2, oracleTurns: 2, oracleTurnsBetter: 2 });
  });

  it("counts oracle games only among the games that ran comparisons", () => {
    const matches = [matchOf([lastTurnChance("team1/6/false/false")], true), matchOf([], true), matchOf([], false)];
    const counts = tallyAll(matches, null).get("sevens")?.get("Elven Union")?.counts;
    expect(counts).toMatchObject({ matches: 3, compared: 2, oracleMatches: 1 });
  });

  it("joins the chances of one turn", () => {
    const counts = tallyOf([lastTurnChance("team1/6/true/false"), lastTurnChance("team1/6/true/false")]);
    expect(counts).toMatchObject({ real: 2, realTurns: 1, oracleTurns: 1, oracleTurnsBetter: 1 });
  });
});
