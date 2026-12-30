import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it, vi } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type PlayerPlacement } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import { PlayerStatus } from "../../src/types/Player";
import { RosterName } from "../../src/types/Team";
import { GameEventNames } from "../../src/types/events";
import { forceDice } from "../utils/test-helpers";

const ARMOUR_BREAKS = [6, 5];
const STUNNED = [2, 3];

function playing(team1Roster: RosterName, team1: PlayerPlacement[], dice: number[]) {
  const game = new HeadlessGame({
    scenario: {
      id: "end-turn-mid-action",
      name: "End Turn while dice are still rolling",
      description: "",
      setup: {
        team1Roster,
        team1Placements: [...team1, { playerIndex: 3, x: 2, y: 9 }],
        team2Placements: [
          { playerIndex: 0, x: 11, y: 5, status: PlayerStatus.PRONE },
          { playerIndex: 1, x: 18, y: 2 },
        ],
        activeTeam: "team1",
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        ballPosition: { x: 1, y: 1 },
      },
    },
    seed: 1,
  });
  forceDice(game.ctx.rng, dice);
  const service = game.ctx.gameService;
  const turns: string[] = [];
  game.ctx.eventBus.on(GameEventNames.TurnStarted, ({ teamId }) => {
    turns.push(teamId);
  });
  return { game, service, turns, players: game.ctx.teams.map((team) => team.players) };
}

describe("End Turn pressed while an action is still being settled", () => {
  it("waits for a Foul, so a player it Stuns turns over at the end of his next turn", async () => {
    const { game, service, turns, players } = playing(
      RosterName.HUMAN,
      [{ playerIndex: 0, x: 10, y: 5 }],
      [...ARMOUR_BREAKS, ...STUNNED]
    );
    const fouler = fixtureValue(players[0]?.[0]);
    const victim = fixtureValue(players[1]?.[0]);
    await game.execute({ type: "declare-action", playerId: fouler.id, action: "foul" });

    await service.foulPlayer(fouler.id, 11, 5);
    service.endTurn();
    await vi.waitFor(() => {
      expect(turns).toEqual(["team2"]);
    });
    expect(victim.status).toBe(PlayerStatus.STUNNED);

    service.endTurn();
    expect(turns).toEqual(["team2", "team1"]);
    expect(victim.status).toBe(PlayerStatus.PRONE);
  });

  it("waits for a Bloodlust bite, and leaves the other coach their whole turn", async () => {
    const { game, service, turns, players } = playing(
      RosterName.VAMPIRE,
      [
        { playerIndex: 0, x: 10, y: 5, skills: [{ type: SkillType.BLOODLUST, parameter: "2+" }] },
        { playerIndex: 1, x: 10, y: 4 },
      ],
      [1, ...STUNNED]
    );
    const vampire = fixtureValue(players[0]?.[0]);
    const thrall = fixtureValue(players[0]?.[1]);
    await game.execute({ type: "declare-action", playerId: vampire.id, action: "move" });
    await game.execute({ type: "use-reaction", accept: false });

    const asked = await game.execute({ type: "end-turn" });
    expect(asked.pendingDecision).toMatchObject({ type: "reaction", skill: SkillType.BLOODLUST });
    service.endTurn();
    expect(turns).toEqual([]);

    await game.execute({ type: "use-reaction", accept: true });
    await vi.waitFor(() => {
      expect(turns).toEqual(["team2"]);
    });
    expect(thrall.status).toBe(PlayerStatus.STUNNED);
    expect(service.getActiveTeamId()).toBe("team2");
  });
});
