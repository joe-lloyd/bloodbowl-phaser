import { describe, expect, it } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import type { PlayerPlacement } from "../../src/types/Scenario";
import { enumerateDecision } from "../../src/simulation/candidates";
import type { Coach } from "../../src/simulation/coach";
import { createCoachRng } from "../../src/simulation/rng";
import { availableActions } from "../../src/simulation/ai/planner";
import {
  type Activation,
  activations,
} from "../../src/simulation/ai/activations";
import { context } from "../../src/simulation/ai/activationContext";
import { handoffActivations } from "../../src/simulation/ai/ballActivations";
import { passPlans } from "../../src/simulation/ai/lastTurns";
import { carrierOf, readBoard } from "../../src/simulation/ai/board";
import {
  DEFAULT_WEIGHTS,
  GAME_TYPE_WEIGHTS,
  ROSTER_WEIGHTS,
} from "../../src/simulation/ai/weights";
import { createSearchCoach } from "../../src/simulation/ai/search";
import { coachFor } from "../../src/simulation/ai/difficulty";
import {
  candidateFor,
  readCandidateKind,
} from "../../scripts/coach/policy-study/candidate";

const SEARCH = 60_000;
const HARD = { samples: 8, options: 4 };

function board(ours: PlayerPlacement[], theirs: PlayerPlacement[]) {
  return new HeadlessGame({
    seed: 1,
    scenario: {
      id: "hard-transfer",
      name: "Hard tests the best transfer",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 3,
        teamRerolls: { team1: 0, team2: 0 },
        team1Placements: ours,
        team2Placements: theirs,
      },
    },
  });
}

const openReceiver = () =>
  board(
    [
      { playerIndex: 0, x: 3, y: 5, hasBall: true, stats: { MA: 3, PA: 3 } },
      { playerIndex: 1, x: 9, y: 5, stats: { MA: 6, AG: 3 } },
      { playerIndex: 2, x: 13, y: 1 },
      { playerIndex: 3, x: 13, y: 9 },
      { playerIndex: 4, x: 13, y: 2 },
    ],
    [
      { playerIndex: 0, x: 0, y: 2 },
      { playerIndex: 1, x: 0, y: 8 },
    ]
  );

const crowdedField = () =>
  board(
    [
      { playerIndex: 0, x: 3, y: 5, hasBall: true, stats: { MA: 3, PA: 2 } },
      { playerIndex: 1, x: 12, y: 5, stats: { MA: 8, AG: 2 } },
      { playerIndex: 2, x: 13, y: 1, stats: { ST: 4 } },
      { playerIndex: 3, x: 13, y: 9, stats: { ST: 4 } },
      { playerIndex: 4, x: 13, y: 2 },
    ],
    [
      { playerIndex: 0, x: 0, y: 2 },
      { playerIndex: 1, x: 0, y: 8 },
      { playerIndex: 2, x: 14, y: 1 },
      { playerIndex: 3, x: 14, y: 9 },
    ]
  );

async function decide(coach: Coach, game: HeadlessGame) {
  const point = await enumerateDecision(game, null);
  const choice = await coach.choose({
    game,
    snapshot: game.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const command = fixtureValue(point.candidates[choice.index]).commands[0];
  const said =
    command.type === "declare-action"
      ? `${command.action}: ${String(choice.note)}`
      : command.type;
  return { command, said };
}

const bestValue = (plans: readonly Activation[]) =>
  Math.max(...plans.map((plan) => plan.value));

async function priced(game: HeadlessGame) {
  const point = await enumerateDecision(game, null);
  const args = {
    board: readBoard(game, "team1"),
    w: DEFAULT_WEIGHTS,
    available: availableActions(point.candidates),
  };
  const carrier = fixtureValue(carrierOf(args.board));
  const c = context(args);
  return {
    pass: bestValue(passPlans(c, carrier)),
    handoff: bestValue(handoffActivations(c, carrier)),
    fourth: fixtureValue(activations(args)[3]).value,
  };
}

async function shortlisted(game: HeadlessGame) {
  const offered: string[][] = [];
  const coach = createSearchCoach({
    budget: HARD,
    playouts: ({ seeds, indices, plans }) => {
      offered.push((plans ?? []).map((plan) => plan.action));
      return Promise.resolve(seeds.map(() => indices.map(() => 0)));
    },
  });
  const { said } = await decide(coach, game);
  return { said, offered: offered[0] };
}

describe("Hard's shortlist keeps the best hand-off and a pass above zero", () => {
  it("leaves out the best pass when it is priced below zero", async () => {
    const { pass } = await priced(openReceiver());
    const { said, offered } = await shortlisted(openReceiver());

    expect([pass < 0, said, offered]).toEqual([
      true,
      "move: moves the ball carrier",
      ["move", "move", "move", "handoff"],
    ]);
  });

  it("adds the best pass above zero that the top four left out", async () => {
    const { pass, fourth } = await priced(crowdedField());
    const { said, offered } = await shortlisted(crowdedField());

    expect([pass > 0, pass < fourth, said, offered]).toEqual([
      true,
      true,
      "move: moves the ball carrier",
      ["move", "block", "block", "pass"],
    ]);
  });

  it("keeps the best hand-off when it is priced below zero", async () => {
    const { handoff } = await priced(openReceiver());
    const { offered } = await shortlisted(openReceiver());

    expect([handoff < 0, offered?.includes("handoff")]).toEqual([true, true]);
  });

  it("leaves Standard moving the carrier on both boards", async () => {
    const standard = coachFor("standard");
    const open = await decide(standard, openReceiver());
    const crowded = await decide(standard, crowdedField());

    expect([open.said, crowded.said]).toEqual([
      "move: moves the ball carrier",
      "move: moves the ball carrier",
    ]);
  });
});

describe("the lab's Hard candidate", () => {
  const weights = {
    weights: DEFAULT_WEIGHTS,
    rosters: ROSTER_WEIGHTS,
    gameTypes: GAME_TYPE_WEIGHTS,
  };

  it(
    "plays the candidate's code at Hard",
    async () => {
      const kind = readCandidateKind("hard", "");
      const hard = await decide(candidateFor(kind, weights), openReceiver());
      const planner = await decide(
        candidateFor(readCandidateKind("planner", ""), weights),
        openReceiver()
      );

      expect([kind, hard.said, planner.said]).toEqual([
        "hard",
        "handoff: hands off (Rush: 2+, Rush: 2+, Catch: 3+)",
        "move: moves the ball carrier",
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
