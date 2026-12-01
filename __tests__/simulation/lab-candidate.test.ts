import { describe, expect, it } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { enumerateDecision } from "../../src/simulation/candidates";
import type { Coach } from "../../src/simulation/coach";
import { createCoachRng } from "../../src/simulation/rng";
import { makeCoach } from "../../src/simulation/commands/shared";
import {
  DEFAULT_WEIGHTS,
  GAME_TYPE_WEIGHTS,
  ROSTER_WEIGHTS,
} from "../../src/simulation/ai/weights";
import {
  candidateFor,
  readCandidateKind,
} from "../../scripts/coach/policy-study/candidate";

const SEARCH = 60_000;
const weights = {
  weights: DEFAULT_WEIGHTS,
  rosters: ROSTER_WEIGHTS,
  gameTypes: GAME_TYPE_WEIGHTS,
};

const openField = () =>
  new HeadlessGame({
    seed: 1,
    scenario: {
      id: "lab-candidate",
      name: "A carrier with a receiver upfield",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 3,
        teamRerolls: { team1: 0, team2: 0 },
        team1Placements: [
          { playerIndex: 0, x: 3, y: 5, hasBall: true },
          { playerIndex: 1, x: 9, y: 5 },
          { playerIndex: 2, x: 13, y: 1 },
        ],
        team2Placements: [
          { playerIndex: 0, x: 6, y: 4 },
          { playerIndex: 1, x: 0, y: 8 },
        ],
      },
    },
  });

async function decide(coach: Coach) {
  const game = openField();
  const point = await enumerateDecision(game, null);
  const choice = await coach.choose({
    game,
    snapshot: game.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const command = fixtureValue(point.candidates[choice.index]).commands[0];
  return `${command.type} ${String(choice.note)}`;
}

describe("the lab's Hard candidate", () => {
  it(
    "chooses what the frozen side's Hard chooses on the same board",
    async () => {
      const candidate = candidateFor(readCandidateKind("hard", ""), weights);
      const frozen = makeCoach("hard", []);

      expect([await decide(candidate), await decide(frozen)]).toEqual([
        "declare-action moves the ball carrier (Rush: 2+)",
        "declare-action moves the ball carrier (Rush: 2+)",
      ]);
    },
    SEARCH
  );

  it("refuses a weight file, which the search cannot take", () => {
    expect(() => readCandidateKind("hard", "weights.json")).toThrow(
      "--candidate hard plays the default weights"
    );
  });
});
