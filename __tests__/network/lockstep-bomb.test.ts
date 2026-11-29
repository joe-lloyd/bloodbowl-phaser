import { describe, expect, it } from "vitest";
import { createMatch } from "./sessionsHarness";
import { type HeadlessGame } from "../../src/headless/HeadlessGame";
import { type HeadlessCommand } from "../../src/headless/protocol";
import { stateChecksum } from "../../src/headless/checksum";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import { enumerateDecision } from "../../src/simulation/candidates";
import { plannerCoach } from "../../src/simulation/ai/planner";
import { createCoachRng } from "../../src/simulation/rng";
import { fixtureValue } from "../../src/testing/fixtureValue";

async function planned(game: HeadlessGame): Promise<HeadlessCommand> {
  const point = await enumerateDecision(game, null);
  const choice = await plannerCoach.choose({
    game,
    snapshot: game.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  return fixtureValue(point.candidates[choice.index]).commands[0];
}

describe("a Bombardier online", () => {
  it("throws a bomb on both engines and lets the other coach pick the interceptor", async () => {
    const match = createMatch({
      seed: 1,
      scenario: {
        id: "lockstep-bomb",
        name: "Lockstep bomb",
        description: "",
        setup: {
          team1Placements: [
            {
              playerIndex: 0,
              x: 14,
              y: 5,
              stats: { MA: 5, ST: 1, AG: 3, PA: 4, AV: 6 },
              skills: [SkillType.BOMBARDIER, SkillType.STUNTY],
            },
          ],
          team2Placements: [
            { playerIndex: 0, x: 1, y: 1, hasBall: true },
            { playerIndex: 1, x: 17, y: 4 },
            { playerIndex: 2, x: 17, y: 6 },
            { playerIndex: 3, x: 18, y: 5 },
          ],
          activeTeam: "team1",
          turn: 3,
          phase: GamePhase.PLAY,
          subPhase: SubPhase.TURN_RECEIVING,
          teamRerolls: { team1: 0, team2: 0 },
        },
      },
    });
    await match.guestGame.execute({ type: "legal-actions" });
    const sent: HeadlessCommand[] = [
      {
        type: "declare-action",
        playerId: "team1-player-1",
        action: "throwBomb",
      },
      { type: "throw-bomb", throwerId: "team1-player-1", x: 17, y: 5 },
    ];
    await planned(match.game);
    for (const command of sent) {
      const response = await match.host.executeLocal(command);
      expect(response.ok).toBe(true);
    }
    expect(match.guestGame.pendingDecision()?.type).toBe("interception");
    const answer = await planned(match.guestGame);
    const answered = await match.guest.sendCommand(answer);
    expect(answered.ok).toBe(true);

    expect(answer.type).toBe("choose-interception");
    expect(match.game.pendingDecision()).toBeNull();
    expect(match.game.ctx.gameService.getState().activeTeamId).toBe(
      match.guestTeamId
    );
    expect(stateChecksum(match.guestGame)).toBe(stateChecksum(match.game));
    expect(match.resyncs).toBe(0);
  });
});
