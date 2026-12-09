import { z } from "zod";
import { describe, expect, it } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type CommandResponse } from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import { PlayerStatus } from "../../src/types/Player";

const FUMBLE_THEN_STUNNED = 7;
const FOUR_THEN_LANDS = 1;
const SUPERB_THEN_LANDS = 2;
const SUPERB_KICK = 5;

interface Launch {
  seed: number;
  skills: SkillType[];
  mode?: "throw" | "kick";
  mateHasBall?: boolean;
}

async function launch({ seed, skills, mode = "kick", mateHasBall }: Launch) {
  const game = new HeadlessGame({
    seed,
    progressionEnabled: true,
    scenario: {
      id: "ktm-rules",
      name: "Kick Team-mate rules",
      description: "",
      setup: {
        team1Placements: [
          { playerIndex: 0, x: 10, y: 5, skills },
          {
            playerIndex: 1,
            x: 11,
            y: 5,
            skills: [SkillType.RIGHT_STUFF],
            ...(mateHasBall && { hasBall: true }),
          },
          { playerIndex: 2, x: 2, y: 1 },
        ],
        team2Placements: [{ playerIndex: 0, x: 1, y: 9 }],
        activeTeam: "team1",
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        teamRerolls: { team1: 0, team2: 0 },
        ...(!mateHasBall && { ballPosition: { x: 3, y: 9 } }),
      },
    },
  });
  const [kicker, mate] = game.ctx.teams[0].players;
  await game.execute({
    type: "declare-action",
    playerId: fixtureValue(kicker).id,
    action: "throwTeamMate",
  });
  const response = await game.execute({
    type: "throw-teammate",
    throwerId: fixtureValue(kicker).id,
    teammateId: fixtureValue(mate).id,
    x: 14,
    y: 5,
    mode,
  });
  return {
    game,
    response,
    kicker: fixtureValue(kicker),
    mate: fixtureValue(mate),
  };
}

const dice = (response: CommandResponse) =>
  response.events
    .filter((e) => e.name === "diceRoll")
    .map((e) => z.object({ description: z.string() }).parse(e.data).description);

const effects = (response: CommandResponse) =>
  response.events
    .filter((e) => e.name === "skillTriggered")
    .map((e) => z.object({ effect: z.string() }).parse(e.data).effect);

function spp(game: HeadlessGame, playerId: string) {
  const stats = game.ctx.matchStats
    .summary()
    .players.find((p) => p.playerId === playerId);
  return {
    superbThrows: stats?.superbThrows,
    safeLandings: stats?.safeLandings,
    sppEarned: stats?.sppEarned,
  };
}

describe("Kick Team-mate uses Throw Team-mate skills", () => {
  it("adds Strong Arm to the kick, turning a 4 into a Superb kick", async () => {
    const { response, mate } = await launch({
      seed: FOUR_THEN_LANDS,
      skills: [SkillType.KICK_TEAM_MATE, SkillType.STRONG_ARM],
    });

    expect(effects(response)).toContain(
      "Strong Arm: +1 to the Kick Team-mate roll"
    );
    expect(dice(response)).toEqual([
      "Kick Team-mate (Human Lineman #1): 4, needs 4+",
      "Team-mate Scatter: 1, 5, 8",
      "Landing (Human Lineman #2): 6, needs 3+",
    ]);
    expect(mate.gridPosition).toEqual({ x: 15, y: 5 });
  });

  it("keeps a plain kick at 5+ without Strong Arm", async () => {
    const { response } = await launch({
      seed: FOUR_THEN_LANDS,
      skills: [SkillType.KICK_TEAM_MATE],
    });

    expect(dice(response)).toEqual([
      "Kick Team-mate (Human Lineman #1): 4, needs 5+",
      "Team-mate Scatter: 1, 5, 8",
      "Landing (Human Lineman #2): 6, needs 4+",
    ]);
  });

  it("scatters a Superb Bullseye kick twice, then offers a Scatter re-roll", async () => {
    const { response } = await launch({
      seed: SUPERB_KICK,
      skills: [SkillType.KICK_TEAM_MATE, SkillType.BULLSEYE],
    });

    expect(dice(response)).toEqual([
      "Kick Team-mate (Human Lineman #1): 5, needs 5+",
      "Team-mate Scatter: 7, 2",
    ]);
    expect(effects(response)).toContain(
      "Bullseye: a Superb Throw scatters 2 instead of 3"
    );
    expect(response.pendingDecision).toMatchObject({
      type: "reaction",
      skill: SkillType.BULLSEYE,
    });
  });
});

describe("a fumbled Kick Team-mate", () => {
  it("knocks out a Stunned kicked player and keeps the turn when they held no ball", async () => {
    const { response, mate, kicker } = await launch({
      seed: FUMBLE_THEN_STUNNED,
      skills: [SkillType.KICK_TEAM_MATE],
    });

    expect(dice(response)).toEqual([
      "Kick Team-mate (Human Lineman #1): 1, needs 5+",
      "Injury Roll (Human Lineman #2): 1 + 6 = 7",
    ]);
    expect(
      response.events
        .filter((e) => e.name === "injuryRolled")
        .map((e) => z.object({ result: z.string() }).parse(e.data).result)
    ).toEqual(["KO"]);
    expect(mate.gridPosition).toBeUndefined();
    expect(mate.status).toBe(PlayerStatus.KO);
    expect(response.snapshot.activeTeamId).toBe("team1");
    expect(response.snapshot.turn.activatedPlayerIds).toContain(kicker.id);
  });

  it("is a Turnover when the kicked player held the ball, which bounces from their square", async () => {
    const { response, mate } = await launch({
      seed: FUMBLE_THEN_STUNNED,
      skills: [SkillType.KICK_TEAM_MATE],
      mateHasBall: true,
    });

    expect(dice(response)).toEqual([
      "Kick Team-mate (Human Lineman #1): 1, needs 5+",
      "Injury Roll (Human Lineman #2): 1 + 6 = 7",
      "Bounce Direction: 6",
    ]);
    expect(mate.status).toBe(PlayerStatus.KO);
    expect(response.snapshot.ballPosition).toEqual({ x: 10, y: 6 });
    expect(response.snapshot.activeTeamId).toBe("team2");
  });
});

describe("Kick Team-mate Star Player Points", () => {
  it("gives the kicker 1 SPP for a Superb kick and the kicked player 1 SPP for landing", async () => {
    const { game, kicker, mate } = await launch({
      seed: SUPERB_THEN_LANDS,
      skills: [SkillType.KICK_TEAM_MATE],
    });

    expect(mate.gridPosition).toEqual({ x: 17, y: 3 });
    expect(spp(game, kicker.id)).toEqual({
      superbThrows: 1,
      safeLandings: 0,
      sppEarned: 1,
    });
    expect(spp(game, mate.id)).toEqual({
      superbThrows: 0,
      safeLandings: 1,
      sppEarned: 1,
    });
  });

  it("gives only the landing SPP after a Subpar kick", async () => {
    const { game, kicker, mate } = await launch({
      seed: FOUR_THEN_LANDS,
      skills: [SkillType.KICK_TEAM_MATE],
    });

    expect(spp(game, kicker.id).sppEarned).toBe(0);
    expect(spp(game, mate.id).sppEarned).toBe(1);
  });

  it("still gives a Superb Throw Team-mate the same SPP", async () => {
    const { game, kicker, mate } = await launch({
      seed: SUPERB_THEN_LANDS,
      skills: [SkillType.THROW_TEAM_MATE],
      mode: "throw",
    });

    expect(spp(game, kicker.id).sppEarned).toBe(1);
    expect(spp(game, mate.id).sppEarned).toBe(1);
  });
});
