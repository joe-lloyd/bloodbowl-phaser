import { z } from "zod";
import { describe, expect, it } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type CommandResponse } from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import { PlayerStatus } from "../../src/types/Player";

const FOUR_THEN_LANDS = 1;
const SUPERB_ON_TARGET = 5;

interface Launch {
  seed: number;
  skills: SkillType[];
}

async function launch({ seed, skills }: Launch) {
  const game = new HeadlessGame({
    seed,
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
          },
          { playerIndex: 2, x: 2, y: 1 },
        ],
        team2Placements: [{ playerIndex: 0, x: 1, y: 9 }],
        activeTeam: "team1",
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        teamRerolls: { team1: 0, team2: 0 },
        ballPosition: { x: 3, y: 9 },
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
    mode: "kick",
  });
  return {
    response,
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

  it("lands a Superb Bullseye kick on the target square with no scatter", async () => {
    const { response, mate } = await launch({
      seed: SUPERB_ON_TARGET,
      skills: [SkillType.KICK_TEAM_MATE, SkillType.BULLSEYE],
    });

    expect(dice(response)).toEqual([
      "Kick Team-mate (Human Lineman #1): 5, needs 5+",
      "Landing (Human Lineman #2): 5, needs 3+",
    ]);
    expect(mate.gridPosition).toEqual({ x: 14, y: 5 });
    expect(mate.status).toBe(PlayerStatus.ACTIVE);
  });
});
