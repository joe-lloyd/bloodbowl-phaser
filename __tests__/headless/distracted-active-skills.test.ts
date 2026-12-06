import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { type Scenario } from "../../src/types/Scenario";
import {
  type Player,
  PlayerCondition,
  PlayerStatus,
  addCondition,
} from "../../src/types/Player";
import { SkillType, getSkill } from "../../src/types/Skills";
import { GameEventNames } from "../../src/types/events";
import { forceDice } from "../utils/test-helpers";
import { whenEngineQuiet } from "../../src/game/core/GameFlowManager";

const scenario: Scenario = {
  id: "distracted-active-skills",
  name: "Distracted active skills",
  description: "attacker blocks a defender",
  setup: {
    team1Placements: [{ playerIndex: 0, x: 10, y: 5 }],
    team2Placements: [
      { playerIndex: 0, x: 11, y: 5 },
      { playerIndex: 1, x: 13, y: 7 },
    ],
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
    ballPosition: { x: 1, y: 1 },
  },
};

const stumble = { type: "pow-dodge" as const, icon: "", label: "Stumble" };
const bothDown = { type: "both-down" as const, icon: "", label: "Both Down" };

function pickMeUpGame(distracted: boolean) {
  const game = new HeadlessGame({ scenario, seed: 5 });
  const [holder, mate] = game.ctx.teams[1].players;
  fixtureValue(holder).skills = [
    ...fixtureValue(holder).skills,
    getSkill(SkillType.PICK_ME_UP),
  ];
  if (distracted)
    addCondition(fixtureValue(holder), PlayerCondition.DISTRACTED);
  fixtureValue(mate).status = PlayerStatus.PRONE;
  return { game, mate: fixtureValue(mate) };
}

function setUp(skill: SkillType, distracted: boolean) {
  const game = new HeadlessGame({ scenario, seed: 5 });
  const attacker = game.ctx.teams[0].players[0];
  const defender = game.ctx.teams[1].players[0];
  fixtureValue(defender).skills = [
    ...fixtureValue(defender).skills,
    getSkill(skill),
  ];
  if (distracted)
    addCondition(fixtureValue(defender), PlayerCondition.DISTRACTED);
  return { game, attacker, defender };
}

async function resolve({
  game,
  attacker,
  defender,
  result,
}: {
  game: HeadlessGame;
  attacker: Player;
  defender: Player;
  result: typeof stumble | typeof bothDown;
}) {
  forceDice(game.ctx.rng, [1, 1, 1, 1]);
  await game.ctx.gameService.resolveBlock(attacker.id, defender.id, result);
  if (game.pendingDecision()?.type === "push-direction") {
    await game.execute({ type: "choose-push-direction", x: 12, y: 5 });
  }
  if (game.pendingDecision()?.type === "follow-up") {
    await game.execute({ type: "choose-follow-up", followUp: false });
  }
}

describe("Distracted players cannot use Active skills", () => {
  it("a Standing Dodge player treats a Stumble as a Push", async () => {
    const { game, attacker, defender } = setUp(SkillType.DODGE, false);
    await resolve({
      game: game,
      attacker: fixtureValue(attacker),
      defender: fixtureValue(defender),
      result: stumble,
    });
    expect(fixtureValue(defender).gridPosition).toEqual({ x: 12, y: 5 });
    expect(fixtureValue(defender).status).toBe(PlayerStatus.ACTIVE);
  });

  it("a Distracted Dodge player is Knocked Down by a Stumble", async () => {
    const { game, attacker, defender } = setUp(SkillType.DODGE, true);
    await resolve({
      game: game,
      attacker: fixtureValue(attacker),
      defender: fixtureValue(defender),
      result: stumble,
    });
    expect(fixtureValue(defender).gridPosition).toEqual({ x: 12, y: 5 });
    expect(fixtureValue(defender).status).toBe(PlayerStatus.PRONE);
  });

  it("a Distracted Block player is Knocked Down on a Both Down", async () => {
    const { game, attacker, defender } = setUp(SkillType.BLOCK, true);
    await resolve({
      game: game,
      attacker: fixtureValue(attacker),
      defender: fixtureValue(defender),
      result: bothDown,
    });
    expect(fixtureValue(attacker).status).toBe(PlayerStatus.PRONE);
    expect(fixtureValue(defender).status).toBe(PlayerStatus.PRONE);
  });

  it.each([
    {
      claim: "stands a prone team-mate up",
      distracted: false,
      status: PlayerStatus.ACTIVE,
    },
    {
      claim: "stands no team-mate up while Distracted",
      distracted: true,
      status: PlayerStatus.PRONE,
    },
  ])("a Pick-me-up player $claim", async ({ distracted, status }) => {
    const { game, mate } = pickMeUpGame(distracted);
    forceDice(game.ctx.rng, [6]);
    await game.execute({ type: "end-turn" });
    expect(mate.status).toBe(status);
  });

  it("a Distracted player's Passive Foul Appearance still applies", async () => {
    const { game, attacker, defender } = setUp(SkillType.FOUL_APPEARANCE, true);
    await game.execute({
      type: "declare-action",
      playerId: fixtureValue(attacker).id,
      action: "block",
    });
    forceDice(game.ctx.rng, [1]);
    const response = await game.execute({
      type: "block",
      attackerId: fixtureValue(attacker).id,
      defenderId: fixtureValue(defender).id,
    });
    expect(response.pendingDecision).toBeNull();
    expect(
      response.events
        .filter((event) => event.name === GameEventNames.SkillTriggered)
        .map((event) => event.data)
    ).toEqual([
      {
        playerId: fixtureValue(defender).id,
        skill: SkillType.FOUL_APPEARANCE,
        effect: "Foul Appearance: the block is cancelled",
      },
    ]);
    expect(fixtureValue(defender).status).toBe(PlayerStatus.ACTIVE);
  });

  it.each([
    [false, ["Mighty Blow: +1 saved for the injury roll"]],
    [true, []],
  ])(
    "a Mighty Blow defender, Distracted %s, on a Both Down: %j",
    async (distracted, effects) => {
      const { game, attacker, defender } = setUp(
        SkillType.MIGHTY_BLOW,
        distracted
      );
      const triggered: { skill: string; effect: string }[] = [];
      game.ctx.eventBus.on(GameEventNames.SkillTriggered, (data) => {
        triggered.push(data);
      });

      forceDice(game.ctx.rng, [1, 1, 1, 1]);
      await game.ctx.gameService.resolveBlock(
        fixtureValue(attacker).id,
        fixtureValue(defender).id,
        bothDown
      );
      await whenEngineQuiet();
      expect(fixtureValue(attacker).status).toBe(PlayerStatus.PRONE);
      expect(
        triggered
          .filter((t) => t.skill === SkillType.MIGHTY_BLOW)
          .map((t) => t.effect)
      ).toEqual(effects);
    }
  );

  it("a Distracted Chainsaw wielder still takes +3 on their Armour Roll", async () => {
    const { game, attacker, defender } = setUp(SkillType.CHAINSAW, true);
    const triggered: { skill: string; effect: string }[] = [];
    game.ctx.eventBus.on(GameEventNames.SkillTriggered, (data) => {
      triggered.push(data);
    });
    await resolve({
      game: game,
      attacker: fixtureValue(attacker),
      defender: fixtureValue(defender),
      result: stumble,
    });
    await whenEngineQuiet();
    expect(fixtureValue(defender).status).not.toBe(PlayerStatus.ACTIVE);
    expect(
      triggered
        .filter((t) => t.skill === SkillType.CHAINSAW)
        .map((t) => t.effect)
    ).toEqual([
      "Chainsaw: +3 to the Armour Roll against the downed wielder",
    ]);
  });
});
