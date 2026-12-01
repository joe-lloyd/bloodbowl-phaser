import { describe, expect, it } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { PlayerPlacement } from "../../src/types/Scenario";
import { enumerateDecision } from "../../src/simulation/candidates";
import {
  availableActions,
  createPlannerCoach,
} from "../../src/simulation/ai/planner";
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
import { fieldPlayer, game } from "./fixtures";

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
