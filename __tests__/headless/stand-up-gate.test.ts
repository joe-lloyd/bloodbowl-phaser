import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type Scenario } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import { PlayerCondition, PlayerStatus } from "../../src/types/Player";

const FAILED_ROLL_SEED = 7;
const PASSED_ROLL_SEED = 1;
const FAILED_BLOODLUST_SEED = 7;
const LASH_OUT_HITS_CARRIER_SEED = 7;

const proneWith = (skill: SkillType, id: string): Scenario => ({
  id,
  name: id,
  description: id,
  setup: {
    team1Placements: [
      {
        playerIndex: 0,
        x: 10,
        y: 5,
        skills: [skill],
        status: PlayerStatus.PRONE,
      },
      { playerIndex: 1, x: 3, y: 8 },
    ],
    team2Placements: [{ playerIndex: 0, x: 18, y: 8 }],
    ballPosition: { x: 1, y: 1 },
    activeTeam: "team1",
    turn: 1,
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
  },
});

async function standUp(skill: SkillType, seed: number) {
  const game = new HeadlessGame({
    scenario: proneWith(skill, `stand-${skill}-${String(seed)}`),
    seed,
  });
  const playerId = fixtureValue(game.ctx.teams[0].players[0]).id;
  const response = await game.execute({ type: "stand-up", playerId });
  return { game, playerId, response };
}

describe("standing up rolls the activation gate", () => {
  it.each([SkillType.BONE_HEAD, SkillType.REALLY_STUPID])(
    "a failed %s roll leaves the player Prone and ends the activation",
    async (skill) => {
      const { response } = await standUp(skill, FAILED_ROLL_SEED);

      const player = fixtureValue(response.snapshot.teams[0]).players[0];
      expect(
        fixtureValue(player).conditions.map((condition) => condition.type)
      ).toEqual([PlayerCondition.DISTRACTED]);
      expect(fixtureValue(player).status).toBe(PlayerStatus.PRONE);
      expect(response.snapshot.activePlayer).toBeNull();
    }
  );

  it("a passed roll stands the player up as a declared Move", async () => {
    const { playerId, response } = await standUp(
      SkillType.BONE_HEAD,
      PASSED_ROLL_SEED
    );

    expect(
      fixtureValue(fixtureValue(response.snapshot.teams[0]).players[0]).status
    ).toBe(PlayerStatus.ACTIVE);
    expect(response.snapshot.activePlayer).toMatchObject({
      id: playerId,
      action: "move",
    });
  });

  it("a failed Bloodlust roll waits for the coach, then stands the player up", async () => {
    const { game, playerId, response } = await standUp(
      SkillType.BLOODLUST,
      FAILED_BLOODLUST_SEED
    );

    expect(response.pendingDecision).toMatchObject({
      skill: SkillType.BLOODLUST,
    });
    expect(
      fixtureValue(fixtureValue(response.snapshot.teams[0]).players[0]).status
    ).toBe(PlayerStatus.PRONE);
    const answered = await game.execute({
      type: "use-reaction",
      accept: true,
    });
    expect(
      fixtureValue(fixtureValue(answered.snapshot.teams[0]).players[0]).status
    ).toBe(PlayerStatus.ACTIVE);
    expect(answered.snapshot.activePlayer).toMatchObject({
      id: playerId,
      action: "move",
      bloodlustUnsated: true,
    });
  });

  it("a lash-out that downs the ball carrier is a Turnover: the player stays Prone", async () => {
    const game = new HeadlessGame({
      scenario: {
        id: `stand-savage-${String(LASH_OUT_HITS_CARRIER_SEED)}`,
        name: "stand-savage",
        description: "stand-savage",
        setup: {
          team1Placements: [
            {
              playerIndex: 0,
              x: 10,
              y: 5,
              skills: [SkillType.ANIMAL_SAVAGERY],
              status: PlayerStatus.PRONE,
            },
            { playerIndex: 1, x: 11, y: 5, hasBall: true },
          ],
          team2Placements: [{ playerIndex: 0, x: 18, y: 8 }],
          activeTeam: "team1",
          turn: 1,
          phase: GamePhase.PLAY,
          subPhase: SubPhase.TURN_RECEIVING,
        },
      },
      seed: LASH_OUT_HITS_CARRIER_SEED,
    });
    const playerId = fixtureValue(game.ctx.teams[0].players[0]).id;
    const response = await game.execute({ type: "stand-up", playerId });

    expect(response.snapshot.activeTeamId).toBe("team2");
    expect(
      fixtureValue(fixtureValue(response.snapshot.teams[0]).players[0]).status
    ).toBe(PlayerStatus.PRONE);
    expect(
      fixtureValue(fixtureValue(response.snapshot.teams[0]).players[1]).status
    ).toBe(PlayerStatus.PRONE);
  });
});
