import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type HeadlessCommand } from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { type PlayerPlacement } from "../../src/types/Scenario";
import { SkillType } from "../../src/types/Skills";
import {
  type Candidate,
  enumerateDecision,
} from "../../src/simulation/candidates";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { createCoachRng } from "../../src/simulation/rng";
import { fixtureValue } from "../../src/testing/fixtureValue";

const BOMBER = "team1-player-1";
const coach = createPlannerCoach();

const bomber: PlayerPlacement = {
  playerIndex: 0,
  x: 14,
  y: 5,
  stats: { MA: 5, ST: 1, AG: 3, PA: 4, AV: 6 },
  skills: [SkillType.BOMBARDIER, SkillType.STUNTY],
};

const FAR_CARRIER: PlayerPlacement = {
  playerIndex: 0,
  x: 1,
  y: 1,
  hasBall: true,
};

const lineman = (
  playerIndex: number,
  x: number,
  y: number
): PlayerPlacement => ({
  playerIndex,
  x,
  y,
});

function game(
  ours: PlayerPlacement[],
  theirs: PlayerPlacement[]
): HeadlessGame {
  return new HeadlessGame({
    seed: 1,
    scenario: {
      id: "bombardier-coach",
      name: "Bombardier choices",
      description: "",
      setup: {
        team1Placements: ours,
        team2Placements: theirs,
        activeTeam: "team1",
        turn: 3,
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        teamRerolls: { team1: 0, team2: 0 },
      },
    },
  });
}

async function pick(
  subject: HeadlessGame,
  keep: (candidate: Candidate) => boolean = () => true
): Promise<HeadlessCommand> {
  const point = await enumerateDecision(subject, null);
  const candidates = point.candidates.filter((candidate) => keep(candidate));
  const choice = await coach.choose({
    game: subject,
    snapshot: subject.snapshot(),
    point: { ...point, candidates },
    rng: createCoachRng(1),
  });
  return fixtureValue(candidates[choice.index]).commands[0];
}

async function choose(subject: HeadlessGame): Promise<HeadlessCommand> {
  const command = await pick(subject);
  const response = await subject.execute(command);
  expect(response.ok, JSON.stringify(command)).toBe(true);
  return command;
}

const declareBomb = {
  type: "declare-action",
  playerId: BOMBER,
  action: "throwBomb",
};

const bunched = () =>
  game(
    [bomber],
    [FAR_CARRIER, lineman(1, 17, 4), lineman(2, 17, 6), lineman(3, 18, 5)]
  );

const notBomb = (candidate: Candidate) =>
  candidate.commands[0].type !== "declare-action" ||
  candidate.commands[0].action !== "throwBomb";

describe("the computer coach's Bombardier", () => {
  it("bombs the empty square between three bunched opponents", async () => {
    const subject = bunched();
    expect(await choose(subject)).toEqual(declareBomb);
    expect(await choose(subject)).toEqual({
      type: "throw-bomb",
      throwerId: BOMBER,
      x: 17,
      y: 5,
    });
  });

  it("would only have moved without the bomb", async () => {
    expect(await pick(bunched(), notBomb)).toMatchObject({
      type: "declare-action",
      playerId: BOMBER,
      action: "move",
    });
  });

  it("does not bomb the same bunch while an opponent marks him", async () => {
    const subject = game(
      [bomber],
      [
        FAR_CARRIER,
        lineman(1, 17, 4),
        lineman(2, 17, 6),
        lineman(3, 18, 5),
        lineman(4, 13, 5),
      ]
    );
    const chosen = await pick(subject);
    expect(chosen).not.toMatchObject(declareBomb);
    expect(chosen).toEqual(await pick(subject, notBomb));
  });

  it("does not bomb a bunch only a Short throw reaches", async () => {
    const subject = game(
      [{ ...bomber, x: 11 }],
      [
        { ...FAR_CARRIER, x: 18, y: 5 },
        lineman(1, 17, 4),
        lineman(2, 17, 6),
        lineman(3, 16, 4),
        lineman(4, 16, 6),
        lineman(5, 18, 4),
        lineman(6, 18, 6),
      ]
    );
    expect(await pick(subject)).toMatchObject({
      type: "declare-action",
      playerId: BOMBER,
      action: "move",
    });
  });

  it("does not bomb an opponent his own team-mates surround", async () => {
    const subject = game(
      [
        bomber,
        lineman(1, 16, 5),
        lineman(2, 18, 5),
        lineman(3, 17, 4),
        lineman(4, 17, 6),
      ],
      [FAR_CARRIER, lineman(1, 17, 5)]
    );
    const chosen = await pick(subject);
    expect(chosen).not.toMatchObject(declareBomb);
    expect(chosen).toEqual(await pick(subject, notBomb));
  });
});
