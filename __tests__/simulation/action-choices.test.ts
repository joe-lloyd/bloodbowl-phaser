import { describe, expect, it } from "vitest";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { HeadlessCommand } from "../../src/headless/protocol";
import { PlayerStatus } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import type { PlayerPlacement } from "../../src/types/Scenario";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { game, step } from "./fixtures";
import { answer } from "./oneOffFixtures";

const id = (subject: HeadlessGame, team: 0 | 1, index: number) =>
  fixtureValue(subject.ctx.teams[team].players[index]).id;

const intercept = (playerId?: string): HeadlessCommand => ({
  type: "choose-interception",
  ...(playerId !== undefined && { playerId }),
});

function interception(reachX: number) {
  const subject = game({
    turn: 3,
    activeTeam: "team2",
    team1Placements: [
      { playerIndex: 1, x: 5, y: 5 },
      { playerIndex: 2, x: reachX, y: 3 },
    ],
    team2Placements: [{ playerIndex: 0, x: 10, y: 5 }],
  });
  subject.ctx.gameService.seedTurnCounts(3);
  const [near, far] = [id(subject, 0, 1), id(subject, 0, 2)];
  const chosen = answer(
    subject,
    {
      type: "interception",
      chooserTeamId: "team1",
      passerId: id(subject, 1, 0),
      candidates: [
        { playerId: near, modifier: -1 },
        { playerId: far, modifier: -2 },
      ],
    },
    [intercept(near), intercept(far), intercept()]
  );
  if (chosen.type !== "choose-interception") return "none";
  if (chosen.playerId === near) return "likelier hands";
  return chosen.playerId === far ? "longer shot" : "none";
}

describe("interception", () => {
  it("tries with the longer shot who would score next turn, and with the likelier hands otherwise", () => {
    expect([interception(17), interception(9)]).toEqual([
      "longer shot",
      "likelier hands",
    ]);
  });
});

const assist = (count: number): HeadlessCommand => ({
  type: "choose-foul-assists",
  count,
});

function foulAssists(cost: number) {
  const subject = game({
    turn: 3,
    team1Placements: [
      { playerIndex: 1, x: 9, y: 5 },
      { playerIndex: 2, x: 11, y: 4 },
      { playerIndex: 3, x: 11, y: 6 },
    ],
    team2Placements: [{ playerIndex: 0, x: 10, y: 5, status: PlayerStatus.PRONE }],
  });
  fixtureValue(subject.ctx.teams[0].players[1]).cost = cost;
  return answer(
    subject,
    {
      type: "foul-assists",
      playerId: id(subject, 0, 1),
      targetId: id(subject, 1, 0),
      chooserTeamId: "team1",
      available: 2,
      defensive: 0,
    },
    [assist(2), assist(1), assist(0)]
  );
}

describe("foul assists", () => {
  it("takes every assist for a lineman, and none for a costly fouler a double would send off", () => {
    expect([foulAssists(50_000), foulAssists(150_000)]).toEqual([
      assist(2),
      assist(0),
    ]);
  });
});

const thrower: PlayerPlacement = {
  playerIndex: 0,
  x: 13,
  y: 5,
  skills: [SkillType.THROW_TEAM_MATE],
  stats: { MA: 4, ST: 5, AG: 5, PA: 3, AV: 10 },
};

const diver = (skills: SkillType[]): PlayerPlacement => ({
  playerIndex: 1,
  x: 14,
  y: 5,
  hasBall: true,
  skills: [SkillType.RIGHT_STUFF, SkillType.DODGE, ...skills],
  stats: { MA: 2, ST: 2, AG: 3, PA: 4, AV: 8 },
});

async function throwStep(skills: SkillType[]) {
  const subject = game({ team1Placements: [thrower, diver(skills)] });
  const coach = createPlannerCoach();
  await step(subject, coach);
  let thrown = await step(subject, coach);
  for (let i = 0; i < 6 && thrown.command.type === "move"; i++)
    thrown = await step(subject, coach);
  return thrown.command;
}

describe("Swoop", () => {
  it("swoops the thrown carrier towards the end zone, and throws a plain carrier without a facing", async () => {
    const swooped = await throwStep([SkillType.SWOOP]);
    const plain = await throwStep([]);
    expect([
      swooped.type === "throw-teammate" && swooped.swoopFacing,
      plain.type === "throw-teammate" && plain.swoopFacing,
    ]).toEqual(["east", undefined]);
  });
});
