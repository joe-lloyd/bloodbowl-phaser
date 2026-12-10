import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { FormationManager } from "../../src/game/managers/FormationManager";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { type Scenario } from "../../src/types/Scenario";
import { createPlayer } from "../../src/types/Player";
import { SkillType, hasSkill } from "../../src/types/Skills";
import { RosterName, type Team } from "../../src/types/Team";
import { getRosterByRosterName } from "../../src/data/RosterTemplates";
import { TeamFactory } from "../../src/game/TeamFactory";
import { stabilizeIds } from "../../src/headless/createHeadlessGame";
import { stampFirstCompletedMatch } from "../../src/game/rules/teamLifecycle";
import { chooseTeamCaptain } from "../../src/game/rules/teamCaptain";
import { teamRerollsLeft } from "../../src/game/teamRerolls";
import { movePlayerToBox } from "../../src/game/rules/playerLocation";
import { diceRollTotals, forceDice } from "../utils/test-helpers";

const scenario: Scenario = {
  id: "team-captain-reroll",
  name: "Team Captain re-roll",
  description: "a Human Lineman picks up beside the team's Captain",
  setup: {
    team1Placements: [
      { playerIndex: 0, x: 4, y: 5 },
      { playerIndex: 1, x: 8, y: 8, teamCaptain: true },
    ],
    team2Placements: [{ playerIndex: 0, x: 16, y: 5 }],
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
    ballPosition: { x: 5, y: 5 },
    teamRerolls: { team1: 1 },
    team1Roster: RosterName.HUMAN,
    team2Roster: RosterName.HUMAN,
  },
};

describe("the Team Captain in a match", () => {
  it("gives the Captain Pro for the game", () => {
    const game = new HeadlessGame({ scenario, seed: 1 });
    expect(
      hasSkill(fixtureValue(game.ctx.teams[0].players[1]).skills, SkillType.PRO)
    ).toBe(true);
  });

  it("spends a Team Re-roll with the Captain on the pitch and rolls no Captain D6", async () => {
    const game = new HeadlessGame({ scenario, seed: 1 });
    const mover = fixtureValue(game.ctx.teams[0].players[0]);
    forceDice(game.ctx.rng, [1, 6]);
    await game.execute({
      type: "declare-action",
      playerId: mover.id,
      action: "move",
    });
    await game.execute({
      type: "move",
      playerId: mover.id,
      path: [{ x: 5, y: 5 }],
    });
    const rerolled = await game.execute({
      type: "use-reroll",
      accept: true,
      source: "team",
    });

    expect(diceRollTotals(rerolled.events, () => true)).toEqual([6]);
    expect(
      teamRerollsLeft(game.ctx.gameService.getState(), game.ctx.teams[0])
    ).toBe(0);
  });
});

function eightManHumans(stableId: string): Team {
  const team = stabilizeIds(
    TeamFactory.createTestTeam(RosterName.HUMAN, stableId, 0xcc0000),
    stableId
  );
  const blitzer = fixtureValue(
    getRosterByRosterName(RosterName.HUMAN).playerTemplates.find(
      (t) => t.positionName === "Human Blitzer"
    )
  );
  const extra = createPlayer(blitzer, team.id, 8);
  extra.id = `${stableId}-player-8`;
  team.players.push(extra);
  return team;
}

function preset() {
  return fixtureValue(
    new FormationManager()
      .getBuiltInFormations(true)
      .find((formation) => formation.name === "Balanced")
  ).positions;
}

async function settingUp() {
  const team1 = eightManHumans("team1");
  chooseTeamCaptain(team1, fixtureValue(team1.players[7]).id);
  const game = new HeadlessGame({
    seed: 3,
    teams: [team1, eightManHumans("team2")],
    startingPhase: GamePhase.SETUP,
  });
  await game.execute({ type: "start-setup", kickingTeamId: "team1" });
  return game;
}

describe("fielding the Team Captain", () => {
  it("refuses a set-up that leaves an available Captain out", async () => {
    const game = await settingUp();
    const positions = preset();
    for (const [index, position] of positions.entries()) {
      await game.execute({
        type: "place-player",
        playerId: fixtureValue(game.ctx.teams[0].players[index]).id,
        x: position.x,
        y: position.y,
      });
    }

    const confirmed = await game.execute({
      type: "confirm-setup",
      teamId: "team1",
    });

    expect(confirmed.ok).toBe(false);
    expect(confirmed.reason).toBe(
      "command-failed: The Team Captain must be set up while they are able to play."
    );
  });

  it("puts the Captain into a preset formation", async () => {
    const game = await settingUp();
    await game.execute({
      type: "apply-formation",
      teamId: "team1",
      formation: preset(),
    });

    expect(fixtureValue(game.ctx.teams[0].players[7]).gridPosition).toEqual({
      x: 2,
      y: 4,
    });
    const confirmed = await game.execute({
      type: "confirm-setup",
      teamId: "team1",
    });
    expect(confirmed.ok).toBe(true);
  });

  it("allows a set-up without a Captain who cannot play", async () => {
    const game = await settingUp();
    movePlayerToBox(fixtureValue(game.ctx.teams[0].players[7]), { box: "ko" });
    await game.execute({
      type: "apply-formation",
      teamId: "team1",
      formation: preset(),
    });

    const confirmed = await game.execute({
      type: "confirm-setup",
      teamId: "team1",
    });
    expect(confirmed.ok).toBe(true);
  });
});

function leagueHumans(stableId: string): Team {
  const team = stabilizeIds(
    TeamFactory.createTestTeam(RosterName.HUMAN, stableId, 0xcc0000),
    stableId
  );
  team.advancementMode = "sevens-skill-selection";
  stampFirstCompletedMatch(team);
  return team;
}

async function confirmBoth(game: HeadlessGame) {
  await game.execute({ type: "confirm-inducements", teamId: "team1" });
  return game.execute({ type: "confirm-inducements", teamId: "team2" });
}

describe("appointing a new Team Captain before a League Fixture", () => {
  it("asks a team without a Captain to appoint one", async () => {
    const game = new HeadlessGame({
      seed: 5,
      teams: [leagueHumans("team1"), leagueHumans("team2")],
      paysWinnings: true,
      startingPhase: GamePhase.SETUP,
    });

    const confirmed = await confirmBoth(game);
    expect(confirmed.pendingDecision).toMatchObject({
      type: "inducement-choice",
      kind: "team-captain",
      chooserTeamId: "team1",
      optional: true,
    });
    const appointed = game.ctx.teams[0].players[2];
    const next = await game.execute({
      type: "choose-inducement",
      playerId: fixtureValue(appointed).id,
    });

    expect(fixtureValue(appointed).teamCaptain).toBe(true);
    expect(hasSkill(fixtureValue(appointed).skills, SkillType.PRO)).toBe(true);
    expect(next.pendingDecision).toMatchObject({
      kind: "team-captain",
      chooserTeamId: "team2",
    });
    await game.execute({ type: "choose-inducement" });
    expect(game.ctx.teams[1].players.some((p) => p.teamCaptain)).toBe(false);
  });

  it("asks nothing in a friendly", async () => {
    const game = new HeadlessGame({
      seed: 5,
      teams: [leagueHumans("team1"), leagueHumans("team2")],
      startingPhase: GamePhase.SETUP,
    });

    const bothConfirmed = await confirmBoth(game);
    expect(bothConfirmed.pendingDecision).toBeNull();
  });
});
