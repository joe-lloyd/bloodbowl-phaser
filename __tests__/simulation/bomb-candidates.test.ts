import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type HeadlessCommand } from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { type PlayerPlacement } from "../../src/types/Scenario";
import { SkillType } from "../../src/types/Skills";
import { GameEventNames } from "../../src/types/events";
import { enumerateDecision } from "../../src/simulation/candidates";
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

async function pick(subject: HeadlessGame): Promise<HeadlessCommand> {
  const point = await enumerateDecision(subject, null);
  const choice = await coach.choose({
    game: subject,
    snapshot: subject.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  return fixtureValue(point.candidates[choice.index]).commands[0];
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

const throwAtBunch = {
  type: "throw-bomb",
  throwerId: BOMBER,
  x: 17,
  y: 5,
} as const;

describe("a Bombardier in the coach's legal list", () => {
  it("is offered a bomb, and the planner still moves him", async () => {
    const subject = bunched();
    const { legalActions } = await subject.execute({ type: "legal-actions" });
    const mine = legalActions?.players.find((p) => p.playerId === BOMBER);
    expect(mine?.actions).toEqual(["move", "blitz", "throwBomb"]);
    expect(await pick(subject)).toEqual({
      type: "declare-action",
      playerId: BOMBER,
      action: "move",
    });
  });

  it("plays a declared bomb out and reaches the next decision", async () => {
    const subject = bunched();
    const turnovers: string[] = [];
    subject.ctx.eventBus.on(GameEventNames.UI_Turnover, (banner) => {
      turnovers.push(JSON.stringify(banner));
    });
    await subject.execute(declareBomb);
    const thrown = await subject.execute(throwAtBunch);
    expect(thrown.ok).toBe(true);
    expect(subject.pendingDecision()?.type).toBe("interception");
    while (subject.pendingDecision()) await choose(subject);
    expect(turnovers).toEqual([]);
    const next = await enumerateDecision(subject, null);
    expect(next.teamId).toBe(subject.ctx.teams[1].id);
    expect(next.pending).toBeNull();
    expect(next.candidates.length).toBeGreaterThan(0);
  });

  it("offers a second Bombardier no bomb once one is thrown", async () => {
    const subject = game(
      [bomber, { ...bomber, playerIndex: 1, x: 4, y: 9 }],
      [FAR_CARRIER, lineman(1, 17, 4), lineman(2, 17, 6), lineman(3, 18, 5)]
    );
    const second = async () => {
      const { legalActions } = await subject.execute({ type: "legal-actions" });
      return legalActions?.players.find((p) => p.playerId === "team1-player-2")
        ?.actions;
    };
    expect(await second()).toContain("throwBomb");
    await subject.execute(declareBomb);
    await subject.execute(throwAtBunch);
    while (subject.pendingDecision()) await choose(subject);
    expect(await second()).toEqual(["move", "blitz"]);
  });

  it("offers only bomb aims while a bomb is declared", async () => {
    const subject = bunched();
    await subject.execute(declareBomb);
    const point = await enumerateDecision(subject, null);
    const kinds = new Set(point.candidates.map((c) => c.commands[0].type));
    expect([...kinds].sort()).toEqual(["end-activation", "throw-bomb"]);
    expect(point.candidates).toHaveLength(124);
  });
});
