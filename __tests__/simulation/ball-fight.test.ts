import { describe, expect, it } from "vitest";
import { readBoard } from "../../src/simulation/ai/board";
import { BALL_FIGHT_FEATURES } from "../../src/simulation/ai/ballFight";
import { features } from "../../src/simulation/ai/evaluate";
import { PlayerStatus } from "../../src/types/Player";
import type { ScenarioSetup } from "../../src/types/Scenario";
import { getSkill, SkillType } from "../../src/types/Skills";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { game } from "./fixtures";

type Setup = Pick<ScenarioSetup, "team1Placements" | "team2Placements" | "ballPosition" | "turn">;

function fightOn(setup: Setup, skills: { block?: boolean; dodge?: boolean } = {}) {
  const match = game(setup);
  match.ctx.gameService.seedTurnCounts(setup.turn ?? 1);
  const [ours, theirs] = match.ctx.teams;
  for (const player of [...ours.players, ...theirs.players]) {
    player.stats = { MA: 6, ST: 3, AG: 3, PA: 4, AV: 9 };
    player.skills = [];
  }
  if (skills.dodge) fixtureValue(ours.players[0]).skills = [getSkill(SkillType.DODGE)];
  if (skills.block) fixtureValue(theirs.players[0]).skills = [getSkill(SkillType.BLOCK)];
  fixtureValue(theirs.players[2]).status = PlayerStatus.PRONE;
  const f = features(readBoard(match, ours.id));
  return Object.fromEntries(
    BALL_FIGHT_FEATURES.filter((name) => f[name] !== 0).map((name) => [name, Math.round(f[name] * 1000) / 1000])
  );
}

const FALLEN = { playerIndex: 2, x: 2, y: 1 };

const carrying = (turn: number): Setup => ({
  turn,
  team1Placements: [
    { playerIndex: 0, x: 10, y: 5, hasBall: true },
    { playerIndex: 1, x: 8, y: 5 },
    { playerIndex: 2, x: 3, y: 5 },
  ],
  team2Placements: [{ playerIndex: 0, x: 11, y: 5 }, { playerIndex: 1, x: 14, y: 5 }, FALLEN],
});

const loose = (turn: number): Setup => ({
  turn,
  ballPosition: { x: 16, y: 5 },
  team1Placements: [{ playerIndex: 0, x: 15, y: 5 }],
  team2Placements: [{ playerIndex: 0, x: 17, y: 8 }, FALLEN],
});

describe("what the end-of-turn score sees around the ball", () => {
  it("sees who can hit our carrier, who covers him and whether he has time to score", () => {
    const threat = { ballToGoal: 0.36, oursReachers: 0.5, oursNear: 1, oursAhead: 2, theirsProne: 1 };
    expect(fightOn(carrying(4))).toEqual({ ...threat, oursHit: 0.75, oursCanMake: 1 });
    expect(fightOn(carrying(5))).toEqual({ ...threat, oursHit: 0.75 });
  });

  it("weighs Block against the carrier and Dodge for him", () => {
    expect(fightOn(carrying(5), { dodge: true })).toMatchObject({ oursDodge: 1, oursHit: 0.556 });
    expect(fightOn(carrying(5), { block: true, dodge: true })).toMatchObject({ oursHit: 0.556 });
  });

  it("counts our players between their carrier and our end zone", () => {
    expect(
      fightOn({
        turn: 4,
        team1Placements: [{ playerIndex: 0, x: 5, y: 5 }, { playerIndex: 1, x: 12, y: 5 }],
        team2Placements: [{ playerIndex: 0, x: 8, y: 5, hasBall: true }, FALLEN],
      })
    ).toEqual({ ballToGoal: 0.44, theirsGoalside: 1, theirsProne: 1 });
  });

  it("sees who can reach a loose ball and run it in", () => {
    const nearer = { ballToGoal: 0.12, looseOurs: 1, looseCloser: 0.333, theirsProne: 1 };
    expect(fightOn(loose(4))).toEqual({ ...nearer, looseWeScore: 1 });
    expect(fightOn(loose(6))).toEqual(nearer);
  });
});
