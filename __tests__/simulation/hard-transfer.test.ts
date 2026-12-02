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
  planIdentity,
  transferPlans,
} from "../../src/simulation/ai/activations";
import { readBoard } from "../../src/simulation/ai/board";
import {
  DEFAULT_WEIGHTS,
  GAME_TYPE_WEIGHTS,
  ROSTER_WEIGHTS,
} from "../../src/simulation/ai/weights";
import {
  type Playouts,
  createSearchCoach,
  scorePlayout,
} from "../../src/simulation/ai/search";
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

const longShot = () =>
  board(
    [
      { playerIndex: 0, x: 13, y: 5, hasBall: true, stats: { MA: 2, PA: 5 } },
      { playerIndex: 1, x: 19, y: 5, stats: { AG: 4 } },
    ],
    [
      { playerIndex: 0, x: 2, y: 1 },
      { playerIndex: 1, x: 2, y: 9 },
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

async function activation(coach: Coach, game: HeadlessGame) {
  const commands: unknown[] = [];
  while (game.ctx.gameService.getState().activePlayer && commands.length < 6) {
    const { command } = await decide(coach, game);
    commands.push(command);
    await game.execute(command);
  }
  return commands;
}

async function pricedPass(game: HeadlessGame) {
  const point = await enumerateDecision(game, null);
  const pass = transferPlans({
    board: readBoard(game, "team1"),
    w: DEFAULT_WEIGHTS,
    available: availableActions(point.candidates),
  }).find((plan) => plan.action === "pass");
  return fixtureValue(pass);
}

function recordedPlayouts() {
  const played = new Set<string>();
  const playouts: Playouts = async ({ root, us, indices, seeds, plans }) => {
    const rows: number[][] = [];
    for (const seed of seeds) {
      const row: number[] = [];
      for (const [k, index] of indices.entries()) {
        const openingPlan = plans?.[k];
        if (openingPlan) played.add(planIdentity(openingPlan));
        row.push(await scorePlayout({ root, us, index, seed, openingPlan }));
      }
      rows.push(row);
    }
    return rows;
  };
  return { played, playouts };
}

async function hardOn(game: HeadlessGame) {
  const pass = planIdentity(await pricedPass(game));
  const { played, playouts } = recordedPlayouts();
  const coach = createSearchCoach({ budget: HARD, playouts });
  const declared = await decide(coach, game);
  return { coach, declared, searchedPass: played.has(pass) };
}

describe("Hard's shortlist keeps the best transfer", () => {
  it(
    "throws a pass priced below zero when its playouts score it higher",
    async () => {
      const game = openReceiver();
      const pass = await pricedPass(game);
      const { coach, declared, searchedPass } = await hardOn(game);
      await game.execute(declared.command);
      const steps = await activation(coach, game);

      expect(pass.value).toBeLessThan(0);
      expect([declared.said, searchedPass, steps]).toEqual([
        "pass: throws a pass (Pass: 3+, Catch: 3+)",
        true,
        [
          ...[
            { x: 4, y: 4 },
            { x: 5, y: 3 },
            { x: 6, y: 4 },
          ].map((step) => ({
            type: "move",
            playerId: "team1-player-1",
            path: [step],
          })),
          { type: "pass", playerId: "team1-player-1", x: 9, y: 5 },
        ],
      ]);
    },
    SEARCH
  );

  it(
    "declines a shortlisted pass when its playouts score it lower",
    async () => {
      const game = longShot();
      const pass = await pricedPass(game);
      const { declared, searchedPass } = await hardOn(game);

      expect(pass.value).toBeLessThan(0);
      expect([declared.said, searchedPass]).toEqual([
        "move: moves the ball carrier",
        true,
      ]);
    },
    SEARCH
  );

  it("keeps the planner's choice when the playouts tie", async () => {
    const offered: string[][] = [];
    const coach = createSearchCoach({
      budget: HARD,
      playouts: ({ seeds, indices, plans }) => {
        offered.push((plans ?? []).map((plan) => plan.action));
        return Promise.resolve(seeds.map(() => indices.map(() => 0)));
      },
    });

    const { said } = await decide(coach, openReceiver());

    expect([said, offered[0]]).toEqual([
      "move: moves the ball carrier",
      ["move", "move", "pass", "handoff"],
    ]);
  });

  it("leaves Standard moving the carrier on both boards", async () => {
    const standard = coachFor("standard");
    const open = await decide(standard, openReceiver());
    const long = await decide(standard, longShot());

    expect([open.said, long.said]).toEqual([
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
      const kind = readCandidateKind("hard");
      const hard = await decide(candidateFor(kind, weights), openReceiver());
      const planner = await decide(
        candidateFor(readCandidateKind("planner"), weights),
        openReceiver()
      );

      expect([kind, hard.said, planner.said]).toEqual([
        "hard",
        "pass: throws a pass (Pass: 3+, Catch: 3+)",
        "move: moves the ball carrier",
      ]);
    },
    SEARCH
  );

  it("refuses roster weights, which the search cannot take", () => {
    expect(() =>
      candidateFor("hard", { ...weights, rosters: {} })
    ).toThrow("--candidate hard takes no roster or game-type weights");
  });
});
