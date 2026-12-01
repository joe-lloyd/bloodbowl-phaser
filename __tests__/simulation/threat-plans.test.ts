import { describe, expect, it } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { PlayerPlacement } from "../../src/types/Scenario";
import { enumerateDecision } from "../../src/simulation/candidates";
import {
  availableActions,
  createPlannerCoach,
  noteFor,
} from "../../src/simulation/ai/planner";
import { context } from "../../src/simulation/ai/activationContext";
import { passActivations } from "../../src/simulation/ai/ballActivations";
import type { ActionType } from "../../src/types/events";
import { activations } from "../../src/simulation/ai/activations";
import {
  type Square,
  projectBoard,
  readBoard,
  toGoal,
} from "../../src/simulation/ai/board";
import { routesFor, scoreChances } from "../../src/simulation/ai/routes";
import { SkillType } from "../../src/types/Skills";
import { DEFAULT_WEIGHTS, type Weights } from "../../src/simulation/ai/weights";
import { createCoachRng } from "../../src/simulation/rng";
import { fieldPlayer, game, step } from "./fixtures";
import { PlayerStatus } from "../../src/types/Player";

const CARRIER = "team1-player-1";
const RECEIVER = "team1-player-2";

async function settled(subject: HeadlessGame): Promise<HeadlessGame> {
  await subject.execute({
    type: "declare-action",
    playerId: CARRIER,
    action: "move",
  });
  await subject.execute({ type: "end-activation", playerId: CARRIER });
  return subject;
}

async function pick(subject: HeadlessGame, weights: Weights = DEFAULT_WEIGHTS) {
  const point = await enumerateDecision(subject, null);
  const choice = await createPlannerCoach({ weights }).choose({
    game: subject,
    snapshot: subject.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const command = fixtureValue(point.candidates[choice.index]).commands[0];
  const [best] = activations({
    board: readBoard(subject, "team1"),
    w: weights,
    available: availableActions(point.candidates),
  });
  const intent = best?.intent;
  return {
    command,
    note: choice.note,
    value: best?.value,
    to: intent && "route" in intent ? intent.route?.to : undefined,
  };
}

function board(
  carrier: Partial<PlayerPlacement>,
  team2Placements: PlayerPlacement[]
): HeadlessGame {
  return game({
    turn: 3,
    team1Placements: [
      {
        playerIndex: 0,
        x: 10,
        y: 5,
        hasBall: true,
        stats: { MA: 6, PA: 4 },
        ...carrier,
      },
      { playerIndex: 1, x: 9, y: 1, stats: { MA: 7, AG: 3 } },
    ],
    team2Placements,
  });
}

const ogre = (x: number, y: number): PlayerPlacement[] => [
  { playerIndex: 0, x, y, stats: { ST: 6 } },
];

const farAway = ogre(0, 10);

const chaser = ogre(4, 9);

const moves = { type: "declare-action", playerId: RECEIVER, action: "move" };

const catches = 4 / 6;

const noThrow = { stats: { MA: 6, PA: 0 } };

const uncaged = { ...DEFAULT_WEIGHTS, cageKeep: 0 };

describe("receiver squares with the scoring threat on top", () => {
  it("adds the chance he scores next turn after a hand-off to an uncaged receiver square", async () => {
    const { command, note, value, to } = await pick(
      await settled(board(noThrow, farAway)),
      uncaged
    );

    expect([command, note, value, to]).toEqual([
      moves,
      "moves to receiver",
      expect.closeTo(DEFAULT_WEIGHTS.receiver + DEFAULT_WEIGHTS.threat * catches, 9),
      { x: 12, y: 3 },
    ]);
  });

  it("adds it to the deep square's throw value when the carrier can pass", async () => {
    const { command, note, value } = await pick(
      await settled(board({}, farAway))
    );
    const quickPass = 1 / 2;

    expect([command, note, value]).toEqual([
      moves,
      "moves to deep",
      expect.closeTo(
        DEFAULT_WEIGHTS.deep * quickPass + DEFAULT_WEIGHTS.threat * catches,
        9
      ),
    ]);
  });

  it("runs out of reach of an opponent who could stop him, which the nearer square is not", async () => {
    const chased = await pick(await settled(board(noThrow, chaser)), uncaged);
    const uncovered = await pick(await settled(board(noThrow, chaser)), {
      ...uncaged,
      threatCover: 0,
    });

    expect([chased.value, chased.to, uncovered.to]).toEqual([
      expect.closeTo(DEFAULT_WEIGHTS.receiver + DEFAULT_WEIGHTS.threat * catches, 9),
      { x: 13, y: 3 },
      { x: 12, y: 3 },
    ]);
  });

  it("is worth nothing to a carrier who can run in himself next turn, so the receiver cages him as before", async () => {
    const chosen = await pick(await settled(board({ x: 12 }, farAway)));

    expect([chosen.command, chosen.note]).toEqual([moves, "moves to cage"]);
  });
});

const rounded = (chance: number) => Number(chance.toFixed(12));

describe("a receiver's reach next turn", () => {
  const subject = game({
    turn: 3,
    team1Placements: [
      { playerIndex: 0, x: 4, y: 5, hasBall: true },
      {
        playerIndex: 1,
        x: 9,
        y: 1,
        stats: { MA: 7, AG: 3 },
        skills: [SkillType.SURE_FEET],
      },
    ],
    team2Placements: [{ playerIndex: 0, x: 14, y: 8 }],
  });
  const runner = fieldPlayer(subject.ctx.teams[0].players[1]);
  const squares: Square[] = [
    { x: 12, y: 3 },
    { x: 11, y: 3 },
    { x: 10, y: 3 },
    { x: 13, y: 7 },
  ];

  const bestRunFrom = (at: Square) => {
    const moved = projectBoard(readBoard(subject, "team1"), [
      { player: runner, at },
    ]);
    const there = fieldPlayer(moved.ours.find((p) => p.id === runner.id));
    const routes = [...routesFor({ board: moved, player: there }).values()];
    return Math.max(
      ...routes.filter((r) => toGoal(moved, r.to) === 0).map((r) => r.chance)
    );
  };

  it("is his best route into the end zone from that square, Sure Feet and Rushes priced", () => {
    const reach = scoreChances(readBoard(subject, "team1"), runner);
    const rush = 5 / 6;

    expect(squares.map((at) => rounded(reach(at)))).toEqual(
      squares.map((at) => rounded(bestRunFrom(at)))
    );
    expect(squares.slice(0, 3).map((at) => reach(at))).toEqual([
      1,
      expect.closeTo(rush + (1 - rush) * rush, 12),
      expect.closeTo(rush ** 2 * (1 + 2 * (1 - rush)), 12),
    ]);
  });
});

const corners = [
  [9, 4],
  [9, 6],
  [11, 4],
  [11, 6],
] as const;

const proneLinemen: PlayerPlacement[] = corners.map(([x, y], i) => ({
  playerIndex: i + 2,
  x,
  y,
  status: PlayerStatus.PRONE,
  stats: { MA: 3 },
}));

const everyLineman = proneLinemen.map(
  ({ playerIndex }) => `team1-player-${String(playerIndex + 1)}`
);

async function rushBoard(acted: readonly string[]): Promise<HeadlessGame> {
  const subject = game({
    turn: 3,
    team1Placements: [
      { playerIndex: 0, x: 10, y: 5, hasBall: true, stats: { MA: 6, PA: 4 } },
      { playerIndex: 1, x: 2, y: 3, stats: { MA: 7, AG: 3 } },
      ...proneLinemen,
    ],
    team2Placements: ogre(19, 10),
  });
  for (const playerId of [CARRIER, ...acted]) {
    await subject.execute({ type: "declare-action", playerId, action: "move" });
    await subject.execute({ type: "end-activation", playerId });
  }
  return subject;
}

async function declarations(subject: HeadlessGame): Promise<string[]> {
  const coach = createPlannerCoach();
  const declared: string[] = [];
  for (let i = 0; i < 60 && subject.snapshot().activeTeamId === "team1"; i++) {
    const { command, note } = await step(subject, coach);
    if (command.type === "declare-action")
      declared.push(`${command.playerId}: ${String(note)}`);
  }
  return declared;
}

describe("a Rush to a threat square", () => {
  const rush = 5 / 6;
  const threat = DEFAULT_WEIGHTS.threat * rush ** 2 * catches;
  const failed = (toCome: number) =>
    (1 - rush) *
    (DEFAULT_WEIGHTS.turnoverBase +
      DEFAULT_WEIGHTS.turnoverPerPlayer * toCome +
      DEFAULT_WEIGHTS.ownDown);

  it("is taken by the last player to act, where the safe-move floor sent him to the carrier", async () => {
    const late = await pick(await rushBoard(everyLineman));
    const floored = await pick(await rushBoard(everyLineman), {
      ...DEFAULT_WEIGHTS,
      rushThreat: 0,
    });
    const threatless = await pick(await rushBoard(everyLineman), {
      ...DEFAULT_WEIGHTS,
      threat: 0,
    });

    expect([late.command, late.note, late.value, late.to, floored]).toEqual([
      moves,
      "moves to deep (Rush: 2+)",
      expect.closeTo(rush * threat - failed(0), 9),
      { x: 10, y: 1 },
      { command: moves, note: "moves to chase", value: 3.5, to: { x: 9, y: 5 } },
    ]);
    expect(threatless).toEqual(floored);
  });

  it("waits while team-mates still have plans whose Turnover would cost more, then goes last", async () => {
    const subject = await rushBoard([]);
    const early = await pick(subject);

    expect([early.command, rush * threat - failed(4)]).toEqual([
      { type: "declare-action", playerId: "team1-player-3", action: "move" },
      expect.closeTo(-0.28, 2),
    ]);
    expect(await declarations(subject)).toEqual([
      ...everyLineman.map((id) => `${id}: stands up`),
      `${RECEIVER}: moves to deep (Rush: 2+)`,
    ]);
  });
});

const ogres = (...squares: [number, number][]): PlayerPlacement[] =>
  squares.map(([x, y], playerIndex) => ({
    playerIndex,
    x,
    y,
    stats: { MA: 5, ST: 6 },
  }));

async function throwsTo(receiver: [number, number]) {
  const [x, y] = receiver;
  const subject = game({
    turn: 3,
    team1Placements: [
      {
        playerIndex: 0,
        x: 10,
        y: 5,
        hasBall: true,
        stats: { MA: 3, PA: 2 },
        skills: [SkillType.PASS],
      },
      {
        playerIndex: 1,
        x,
        y,
        stats: { MA: 3, AG: 2 },
        skills: [SkillType.CATCH],
      },
    ],
    team2Placements: ogres([3, 5], [3, 7]),
  });
  await subject.execute({
    type: "declare-action",
    playerId: RECEIVER,
    action: "move",
  });
  await subject.execute({ type: "end-activation", playerId: RECEIVER });
  await subject.execute({
    type: "declare-action",
    playerId: CARRIER,
    action: "pass",
  });
  const point = await enumerateDecision(subject, null);
  const choice = await createPlannerCoach().choose({
    game: subject,
    snapshot: subject.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const c = context({
    board: readBoard(subject, "team1"),
    w: DEFAULT_WEIGHTS,
    available: new Map([[CARRIER, new Set<ActionType>(["pass"])]]),
  });
  const carrier = fieldPlayer(subject.ctx.teams[0].players[0]);
  return {
    command: fixtureValue(point.candidates[choice.index]).commands[0],
    note: choice.note,
    value: passActivations(c, carrier)[0]?.value,
  };
}

describe("a pass that puts the scoring threat in a receiver's hands", () => {
  it("goes to a receiver who has already moved, whom main could not throw to", async () => {
    const { command, note, value } = await throwsTo([15, 4]);
    const sure = 35 / 36;
    const rush = 5 / 6;
    const keep = (1 - DEFAULT_WEIGHTS.threatCover) ** 2;
    const nextTurnPass = (8 / 9) * sure;
    const waited = rush * nextTurnPass * keep;
    const created = 1 - waited - (1 - rush);
    const squaresGained = 2;
    const urgency = 2;
    const progress =
      squaresGained * DEFAULT_WEIGHTS.advance * urgency +
      DEFAULT_WEIGHTS.threat * created;
    const thrown = sure * sure;

    expect([command.type, note, value]).toEqual([
      "move",
      "throws a pass (Pass: 2+, Catch: 2+)",
      expect.closeTo(
        thrown * progress -
          (1 - thrown) *
            (DEFAULT_WEIGHTS.turnoverBase +
              DEFAULT_WEIGHTS.ownDown +
              DEFAULT_WEIGHTS.ballLoss) -
          2,
        9
      ),
    ]);
  });

  it("still ends the activation when that receiver stands no nearer the end zone", async () => {
    const { command, value } = await throwsTo([10, 1]);

    expect([command, value]).toEqual([
      { type: "end-activation", playerId: CARRIER },
      undefined,
    ]);
  });
});

async function handOffBoard(carrierSkills: SkillType[]) {
  const subject = game({
    turn: 3,
    team1Placements: [
      {
        playerIndex: 0,
        x: 9,
        y: 5,
        hasBall: true,
        stats: { MA: 3, PA: 2 },
        skills: [SkillType.PASS, ...carrierSkills],
      },
      {
        playerIndex: 1,
        x: 9,
        y: 1,
        stats: { MA: 3, AG: 2 },
        skills: [SkillType.CATCH],
      },
      { playerIndex: 2, x: 2, y: 1 },
      { playerIndex: 3, x: 2, y: 9 },
    ],
    team2Placements: [
      { playerIndex: 0, x: 11, y: 4 },
      { playerIndex: 1, x: 11, y: 5 },
      { playerIndex: 2, x: 11, y: 6 },
    ],
  });
  const point = await enumerateDecision(subject, null);
  const plans = activations({
    board: readBoard(subject, "team1"),
    w: DEFAULT_WEIGHTS,
    available: availableActions(point.candidates),
  });
  return plans
    .filter((plan) => plan.player.id === RECEIVER || plan.player.id === CARRIER)
    .map((plan) => `${plan.player.id}: ${noteFor(plan)}`)
    .slice(0, 3);
}

describe("the receiver a planned hand-off needs", () => {
  it("is held back from the cage corner he would otherwise fill", async () => {
    expect(await handOffBoard([])).toEqual([
      `${CARRIER}: hands off (Catch: 2+)`,
      `${CARRIER}: moves the ball carrier`,
      `${RECEIVER}: blitzes`,
    ]);
  });

  it("fills it when the carrier keeps the ball with My Ball", async () => {
    expect(await handOffBoard([SkillType.MY_BALL])).toEqual([
      `${CARRIER}: moves the ball carrier`,
      `${RECEIVER}: moves to cage`,
      `${RECEIVER}: blitzes`,
    ]);
  });
});
