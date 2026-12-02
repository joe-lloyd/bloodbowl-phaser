import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { stabilizeIds } from "../../src/headless/createHeadlessGame";
import { createLineupTeam } from "../../src/simulation/lineups";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { createCoachRng } from "../../src/simulation/rng";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { RosterName } from "../../src/types/Team";

const VAMPIRES = [
  [7, 4],
  [11, 1],
  [10, 2],
  [12, 4],
  [12, 1],
  [14, 6],
  [9, 6],
] as const;

const UNION = [
  [10, 0],
  [6, 0],
  [14, 0],
  [12, 2],
  [8, 3],
  [15, 5],
  [5, 7],
] as const;

function sidelineCarrier(): HeadlessGame {
  return new HeadlessGame({
    seed: 1,
    teams: [
      stabilizeIds(createLineupTeam(RosterName.VAMPIRE, "Home", 1), "team1"),
      stabilizeIds(createLineupTeam(RosterName.ELVEN_UNION, "Away", 2), "team2"),
    ],
    scenario: {
      id: "gaze-carrier",
      name: "Gaze the sideline carrier",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 3,
        teamRerolls: { team1: 0, team2: 0 },
        team1Placements: VAMPIRES.map(([x, y], playerIndex) => ({
          playerIndex,
          x,
          y,
        })),
        team2Placements: UNION.map(([x, y], playerIndex) => ({
          playerIndex,
          x,
          y,
          ...(playerIndex === 0 && { hasBall: true as const }),
        })),
      },
    },
  });
}

describe("Hypnotic Gaze on the ball carrier", () => {
  it("gazes the sideline carrier before the blitz instead of blocking", async () => {
    const subject = sidelineCarrier();
    const point = await enumerateDecision(subject, null);
    const choice = await createPlannerCoach().choose({
      game: subject,
      snapshot: subject.snapshot(),
      point,
      rng: createCoachRng(1),
    });
    expect(fixtureValue(point.candidates[choice.index]).commands[0]).toEqual({
      type: "declare-action",
      playerId: "team1-player-4",
      action: "gaze",
    });
  });
});
