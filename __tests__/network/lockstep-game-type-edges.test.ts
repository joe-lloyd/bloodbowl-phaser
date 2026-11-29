import { describe, expect, it } from "vitest";
import { createMatch } from "./sessionsHarness";
import { stateChecksum } from "../../src/headless/checksum";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { type PlayerPlacement } from "../../src/types/Scenario";
import { SkillType } from "../../src/types/Skills";
import type { MatchFormat } from "../../src/game/variants/activeMatch";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { BEACH, MARKET, forceDice } from "../utils/pitchGame";

function onlineMatch(
  format: MatchFormat,
  [team1Placements, team2Placements]: [PlayerPlacement[], PlayerPlacement[]],
  dice: number[]
) {
  const match = createMatch({
    seed: 1,
    format,
    scenario: {
      id: "lockstep-game-type-edges",
      name: "Lockstep game type edges",
      description: "",
      setup: {
        team1Placements,
        team2Placements,
        activeTeam: "team1",
        turn: 3,
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        teamRerolls: { team1: 0, team2: 0 },
      },
    },
  });
  forceDice(match.game.ctx.rng, dice);
  forceDice(match.guestGame.ctx.rng, dice);
  return match;
}

describe("game type edges online", () => {
  it("keeps a Fanatic out of a market stall on both engines", async () => {
    const match = onlineMatch(
      MARKET,
      [
        [{ playerIndex: 0, x: 10, y: 4, skills: [SkillType.BALL_AND_CHAIN] }],
        [{ playerIndex: 0, x: 20, y: 7 }],
      ],
      [3, 3]
    );
    await match.host.executeLocal({
      type: "declare-action",
      playerId: "team1-player-1",
      action: "ballAndChain",
    });
    const lurched = await match.host.executeLocal({
      type: "ball-and-chain",
      playerId: "team1-player-1",
      x: -1,
      y: 0,
    });

    expect(lurched.ok).toBe(true);
    const fanatic = fixtureValue(match.guestGame.ctx.teams[0].players[0]);
    expect(fanatic.gridPosition).toEqual({ x: 10, y: 4 });
    expect(stateChecksum(match.guestGame)).toBe(stateChecksum(match.game));
    expect(match.resyncs).toBe(0);
  });

  it("throws a Dump-Off back onto the sand on both engines", async () => {
    const match = onlineMatch(
      BEACH,
      [
        [{ playerIndex: 0, x: 8, y: 2 }],
        [
          {
            playerIndex: 0,
            x: 9,
            y: 1,
            skills: [SkillType.DUMP_OFF],
            hasBall: true,
          },
        ],
      ],
      [3, 2, 2, 2, 4, 2]
    );
    await match.host.executeLocal({
      type: "declare-action",
      playerId: "team1-player-1",
      action: "block",
    });
    await match.host.executeLocal({
      type: "block",
      attackerId: "team1-player-1",
      defenderId: "team2-player-1",
    });
    const answered = await match.guest.sendCommand({
      type: "use-reaction",
      accept: true,
    });

    expect(answered.ok).toBe(true);
    expect(match.game.ctx.gameService.getState().balls[0].at).toEqual({
      x: 8,
      y: 1,
    });
    expect(stateChecksum(match.guestGame)).toBe(stateChecksum(match.game));
    expect(match.resyncs).toBe(0);
  });
});
