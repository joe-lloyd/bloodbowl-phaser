import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { diceOf } from "../utils/headless-events";
import { type Scenario } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import { PlayerCondition, PlayerStatus } from "../../src/types/Player";

function scenario(
  skill: SkillType,
  opts: { ball?: { x: number; y: number }; status?: PlayerStatus; mate?: boolean }
): Scenario {
  return {
    id: "prone-special-actions",
    name: "A Prone player declares a move-first Special Action",
    description: "a Prone player two squares from an opponent",
    setup: {
      team1Placements: [
        {
          playerIndex: 0,
          x: 10,
          y: 5,
          skills: [skill],
          status: opts.status ?? PlayerStatus.PRONE,
        },

        { playerIndex: 1, x: 2, y: 9 },
        ...(opts.mate
          ? [{ playerIndex: 2, x: 10, y: 6, skills: [SkillType.RIGHT_STUFF] }]
          : []),
      ],
      team2Placements: [{ playerIndex: 0, x: 12, y: 5 }],
      activeTeam: "team1",
      phase: GamePhase.PLAY,
      subPhase: SubPhase.TURN_RECEIVING,
      ballPosition: opts.ball ?? { x: 1, y: 1 },
    },
  };
}

async function legalFor(game: HeadlessGame) {
  const legal = await game.execute({ type: "legal-actions" });
  return legal.legalActions?.players.find(
    (p) => p.playerId === fixtureValue(game.ctx.teams[0].players[0]).id
  )?.actions;
}

describe("a Prone player with Hypnotic Gaze", () => {
  it("is offered the gaze, stands as part of the move and gazes", async () => {
    const game = new HeadlessGame({
      scenario: scenario(SkillType.HYPNOTIC_GAZE, {}),
      seed: 2,
    });
    const gazerId = fixtureValue(game.ctx.teams[0].players[0]).id;
    const targetId = fixtureValue(game.ctx.teams[1].players[0]).id;
    expect(await legalFor(game)).toContain("gaze");

    const declared = await game.execute({
      type: "declare-action",
      playerId: gazerId,
      action: "gaze",
    });
    expect(declared.ok).toBe(true);
    await game.execute({
      type: "move",
      playerId: gazerId,
      path: [{ x: 11, y: 5 }],
    });
    expect(fixtureValue(game.ctx.teams[0].players[0]).status).toBe(
      PlayerStatus.ACTIVE
    );

    expect(game.ctx.gameService.getMovementUsed(gazerId)).toBe(4);

    const gazed = await game.execute({
      type: "special-action",
      action: "gaze",
      attackerId: gazerId,
      defenderId: targetId,
    });
    expect(gazed.ok).toBe(true);
    expect(
      fixtureValue(game.ctx.teams[1].players[0]).conditions?.map((c) => c.type)
    ).toEqual([PlayerCondition.DISTRACTED]);
  });
});

describe("a Prone player with Punt", () => {
  it("is offered the Punt when the loose ball is reachable", async () => {
    const game = new HeadlessGame({
      scenario: scenario(SkillType.PUNT, { ball: { x: 10, y: 7 } }),
      seed: 2,
    });
    expect(await legalFor(game)).toContain("punt");

    const declared = await game.execute({
      type: "declare-action",
      playerId: fixtureValue(game.ctx.teams[0].players[0]).id,
      action: "punt",
    });
    expect(declared.ok).toBe(true);
  });
});

describe("a Prone player with Stab", () => {
  it("still may not declare the Stab, which has no free Move first", async () => {
    const game = new HeadlessGame({
      scenario: {
        ...scenario(SkillType.STAB, {}),
        setup: {
          ...scenario(SkillType.STAB, {}).setup,
          team2Placements: [{ playerIndex: 0, x: 11, y: 5 }],
        },
      },
      seed: 2,
    });
    expect(await legalFor(game)).not.toContain("stab");

    const declared = await game.execute({
      type: "declare-action",
      playerId: fixtureValue(game.ctx.teams[0].players[0]).id,
      action: "stab",
    });
    expect(declared.ok).toBe(false);
  });
});

async function proneTeamMateThrow(skill: SkillType, mode: "throw" | "kick") {
  const game = new HeadlessGame({
    scenario: scenario(skill, { mate: true }),
    seed: 2,
  });
  const [thrower, , mate] = game.ctx.teams[0].players;
  const throwerId = fixtureValue(thrower).id;
  expect(await legalFor(game)).toContain("throwTeamMate");
  const declared = await game.execute({
    type: "declare-action",
    playerId: throwerId,
    action: "throwTeamMate",
  });
  expect(declared.ok).toBe(true);
  await game.execute({ type: "stand-up", playerId: throwerId });
  expect(fixtureValue(thrower).status).toBe(PlayerStatus.ACTIVE);
  expect(game.ctx.gameService.getMovementUsed(throwerId)).toBe(3);
  const thrown = await game.execute({
    type: "throw-teammate",
    throwerId,
    teammateId: fixtureValue(mate).id,
    x: 14,
    y: 6,
    mode,
  });
  return { thrown, mate: fixtureValue(mate) };
}

describe("a Prone player with Throw or Kick Team-mate", () => {
  it.each([
    [SkillType.THROW_TEAM_MATE, "throw", "Throw Team-mate"],
    [SkillType.KICK_TEAM_MATE, "kick", "Kick Team-mate"],
  ] as const)(
    "declares %s, stands as part of the move and launches the team-mate",
    async (skill, mode, rollName) => {
      const { thrown, mate } = await proneTeamMateThrow(skill, mode);
      expect(diceOf(thrown.events)).toEqual([
        `${rollName} (Human Lineman #1): 5, needs 5+`,
        "Team-mate Scatter: 3, 3, 5",
        "Landing (Human Lineman #3): 6, needs 3+",
      ]);
      expect(mate.gridPosition).toEqual({ x: 17, y: 4 });
    }
  );

  it("may not declare the throw while Stunned", async () => {
    const game = new HeadlessGame({
      scenario: scenario(SkillType.THROW_TEAM_MATE, {
        mate: true,
        status: PlayerStatus.STUNNED,
      }),
      seed: 2,
    });
    const declared = await game.execute({
      type: "declare-action",
      playerId: fixtureValue(game.ctx.teams[0].players[0]).id,
      action: "throwTeamMate",
    });
    expect(declared.ok).toBe(false);
  });
});
