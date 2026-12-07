import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type HeadlessCommand } from "../../src/headless/protocol";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { createSearchCoach } from "../../src/simulation/ai/search";
import { createCoachRng } from "../../src/simulation/rng";
import type { Coach } from "../../src/simulation/coach";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import type { PlayerPlacement, ScenarioSetup } from "../../src/types/Scenario";

const TROLL = 0;
const DIVER = 1;
const LINEMAN = 2;

const troll = (x: number, y: number): PlayerPlacement => ({
  playerIndex: TROLL,
  x,
  y,
  skills: [
    SkillType.THROW_TEAM_MATE,
    SkillType.REALLY_STUPID,
    SkillType.STRONG_ARM,
  ],
  stats: { MA: 4, ST: 5, AG: 5, PA: 5, AV: 10 },
});

const diver = (x: number, y: number): PlayerPlacement => ({
  playerIndex: DIVER,
  x,
  y,
  skills: [
    SkillType.RIGHT_STUFF,
    SkillType.SWOOP,
    SkillType.STUNTY,
    SkillType.DODGE,
  ],
  stats: { MA: 6, ST: 2, AG: 3, PA: 6, AV: 8 },
});

const lineman = (
  x: number,
  y: number,
  hasBall = false
): PlayerPlacement => ({
  playerIndex: LINEMAN,
  x,
  y,
  ...(hasBall && { hasBall: true }),
  skills: [SkillType.SURE_HANDS],
  stats: { MA: 6, ST: 3, AG: 3, PA: 4, AV: 9 },
});

function game(setup: Partial<ScenarioSetup>, seed: number) {
  return new HeadlessGame({
    seed,
    scenario: {
      id: "launch-plays",
      name: "Launch plays",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 3,
        teamRerolls: { team1: 1, team2: 1 },
        team1Placements: [],
        team2Placements: [],
        ...setup,
      },
    },
  });
}

async function step(subject: HeadlessGame, coach: Coach) {
  const point = await enumerateDecision(subject, null);
  const choice = await coach.choose({
    game: subject,
    snapshot: subject.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const command = fixtureValue(point.candidates[choice.index]).commands[0];
  const result = await subject.execute(command);
  expect({ command, ok: result.ok }).toMatchObject({ ok: true });
  return command;
}

async function playTurn(subject: HeadlessGame, coach: Coach) {
  const played: HeadlessCommand[] = [];
  while (subject.snapshot().activeTeamId === "team1" && played.length < 40)
    played.push(await step(subject, coach));
  return played;
}

const idOf = (subject: HeadlessGame, index: number) =>
  fixtureValue(subject.ctx.teams[0].players[index]).id;

const declaredIds = (played: readonly HeadlessCommand[]): string[] =>
  played.flatMap((c) => (c.type === "declare-action" ? [c.playerId] : []));

function apart(subject: HeadlessGame, a: number, b: number): number {
  const at = (i: number) =>
    fixtureValue(fixtureValue(subject.ctx.teams[0].players[i]).gridPosition);
  return Math.max(Math.abs(at(a).x - at(b).x), Math.abs(at(a).y - at(b).y));
}

const idleBoard = (diverAt: [number, number]) =>
  game(
    {
      ballPosition: { x: 18, y: 10 },
      team1Placements: [troll(8, 8), diver(...diverAt), lineman(2, 1)],
      team2Placements: [
        { playerIndex: 0, x: 19, y: 0 },
        { playerIndex: 1, x: 17, y: 1 },
      ],
    },
    1
  );

const blockBoard = () =>
  game(
    {
      team1Placements: [troll(6, 5), diver(11, 2), lineman(2, 5, true)],
      team2Placements: [
        { playerIndex: 0, x: 7, y: 5, stats: { MA: 5, ST: 2, AG: 3, PA: 4, AV: 8 } },
        { playerIndex: 1, x: 16, y: 9 },
      ],
    },
    1
  );

const CHAIN_SEED = 1;

const chainBoard = () =>
  game(
    {
      turn: 6,
      ballPosition: { x: 6, y: 5 },
      team1Placements: [troll(9, 4), diver(10, 5), lineman(5, 5)],
      team2Placements: [
        { playerIndex: 0, x: 6, y: 7 },
        { playerIndex: 1, x: 3, y: 9 },
      ],
    },
    CHAIN_SEED
  );

describe("Doom Diver parked beside the Troll", () => {
  it("ends the turn beside the Troll when he has nothing better to do", async () => {
    const subject = idleBoard([4, 5]);
    await playTurn(subject, createPlannerCoach());

    expect(apart(subject, DIVER, TROLL)).toBe(1);
  });

  it("moves the diver in before the Really Stupid Troll activates", async () => {
    const subject = blockBoard();
    const played = await playTurn(subject, createPlannerCoach());
    const order = declaredIds(played);

    expect(order.indexOf(idOf(subject, DIVER))).toBeGreaterThanOrEqual(0);
    expect(order.indexOf(idOf(subject, DIVER))).toBeLessThan(
      order.indexOf(idOf(subject, TROLL))
    );
  });
});

function chainStep(c: HeadlessCommand): string[] {
  if (c.type === "declare-action") return [`${c.playerId} ${c.action}`];
  if (c.type === "handoff") return [`hand-off to ${c.targetId}`];
  return c.type === "throw-teammate" ? [`throw ${c.teammateId}`] : [];
}

const chainSteps = (played: readonly HeadlessCommand[]) =>
  played.flatMap((c) => chainStep(c));

describe("Pick-up, hand-off, throw and run", () => {
  it("plays the whole chain in order and scores", async () => {
    const subject = chainBoard();
    const played = await playTurn(subject, createPlannerCoach());
    expect(chainSteps(played)).toEqual([
      `${idOf(subject, LINEMAN)} handoff`,
      `hand-off to ${idOf(subject, DIVER)}`,
      `${idOf(subject, TROLL)} throwTeamMate`,
      `throw ${idOf(subject, DIVER)}`,
      `${idOf(subject, DIVER)} move`,
    ]);
    expect(subject.snapshot().score).toEqual({ team1: 1, team2: 0 });
  });

  it("opens the chain with the hand-off at Hard", async () => {
    const subject = chainBoard();
    const coach = createSearchCoach({ budget: { samples: 4, options: 3 } });

    expect(await step(subject, coach)).toEqual({
      type: "declare-action",
      playerId: idOf(subject, LINEMAN),
      action: "handoff",
    });
  });

  it("keeps the hand-off off the board when the Troll has already acted", async () => {
    const subject = chainBoard();
    await subject.execute({
      type: "declare-action",
      playerId: idOf(subject, TROLL),
      action: "move",
    });
    await subject.execute({
      type: "end-activation",
      playerId: idOf(subject, TROLL),
    });
    const played = await playTurn(subject, createPlannerCoach());

    expect(played.some((c) => c.type === "handoff")).toBe(false);
  });
});
