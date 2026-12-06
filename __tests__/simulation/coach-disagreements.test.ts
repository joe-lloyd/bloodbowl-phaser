import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseJson } from "../../src/boundary/json";
import { matchSaveSchema } from "../../src/boundary/schemas/MatchSave";
import { sampleBoards } from "../../scripts/coach/disagreements/boards";
import { bucketsOf } from "../../scripts/coach/disagreements/buckets";
import { groupsOf, disagreementsOf } from "../../scripts/coach/disagreements/groups";
import { teach } from "../../scripts/coach/disagreements/teacher";
import { tacticalGame } from "../../scripts/coach/policy-lab/fixtures";
import type { PlayerPlacement } from "../../src/types/Scenario";

const carrierOrBlitz = {
  save: parseJson(
    gunzipSync(
      readFileSync(
        path.join(__dirname, "../fixtures/disagreement-carrier-blitz.save.json.gz")
      )
    ).toString(),
    matchSaveSchema
  ),
  us: "team1",
};

const lastTurn: PlayerPlacement[][] = [
  [
    { playerIndex: 0, x: 12, y: 5, hasBall: true, stats: { MA: 6 } },
    { playerIndex: 1, x: 14, y: 3 },
    { playerIndex: 2, x: 11, y: 7 },
  ],
  [
    { playerIndex: 0, x: 13, y: 6 },
    { playerIndex: 1, x: 16, y: 4 },
    { playerIndex: 2, x: 17, y: 7 },
  ],
];

function rootOf([team1Placements = [], team2Placements = []]: PlayerPlacement[][], turn: number, half2: boolean) {
  const game = tacticalGame(
    { turn, teamRerolls: { team1: 1, team2: 1 }, team1Placements, team2Placements },
    { opponentTurnsPlayed: half2 ? 6 : turn - 1, half2 }
  );
  return { save: game.matchSave(), us: "team1" };
}

const budget = { samples: 16, options: 4, seed: 9 };

describe("the disagreement miner", () => {
  it("records a clear disagreement where the search blitzes before the carrier moves", async () => {
    const lesson = await teach(carrierOrBlitz, budget);
    expect(lesson?.clear).toBe(true);
    expect(lesson?.best).toBe(3);
    expect(lesson?.gap).toBeCloseTo(0.3428, 4);
    expect(lesson?.se).toBeCloseTo(0.0496, 4);
    const { team, ...board } = lesson?.situation ?? { team: { players: [] } };
    expect(board).toEqual({
      ball: "ours",
      carrierToGoal: 13,
      lead: 0,
      half: 1,
      turnsLeft: 4,
      rerolls: 2,
      acted: 0,
      toAct: 6,
    });
    expect(bucketsOf([team])).toEqual([
      [
        "Mean MA 6.1 or more",
        "Mean ST under 3",
        "Mean AV 8.4 to 8.9",
        "Dodge on 30% or more of players",
        "A big guy, ST 5+",
        "A passer, PA 3+ or Pass",
        "Some Stunty",
      ],
    ]);
    expect(lesson?.options.map((o) => ({ ...o.choice, price: Math.round(o.choice.price) }))).toEqual([
      { kind: "move", intent: "carrier", price: 31, rolls: [], carrier: true, from: { x: 6, y: 3 }, aim: { x: 8, y: 2 } },
      { kind: "hand-off", intent: "handoff", price: 30, rolls: ["catch 3+"], carrier: true, from: { x: 6, y: 3 }, aim: { x: 8, y: 3 } },
      { kind: "move", intent: "reposition", price: 28, rolls: [], carrier: false, from: { x: 8, y: 5 }, aim: { x: 7, y: 2 } },
      { kind: "blitz", intent: "blitz", price: 27, rolls: [], carrier: false, from: { x: 5, y: 4 }, aim: { x: 10, y: 5 } },
    ]);
    const matches = lesson ? [{ seed: 1, gameType: "sevens" as const, declarations: 1, skipped: 0, lessons: [lesson] }] : [];
    expect(groupsOf(disagreementsOf(matches)).map(({ label, count }) => ({ label, count }))).toEqual([
      { label: "The planner moves the carrier; the search blitzes. We hold the ball, 3+ players still to act", count: 1 },
    ]);
  }, 60_000);

  it("keeps no disagreement on the last turn of the game, where every option scores the same", async () => {
    const lesson = await teach(rootOf(lastTurn, 6, true), budget);
    expect(lesson?.clear).toBe(false);
    expect(lesson?.options[0]?.choice.kind).toBe("move");
  }, 60_000);

  it("records the move the Halfling planner made, priced with the planner's own weight layers", async () => {
    const { boards } = await sampleBoards({ gameType: "street-bowl", seed: 46, pairing: 11, perGame: 4 });
    const third = boards[2];
    const lesson = third ? await teach(third, { samples: 1, options: 2, seed: 1 }) : null;
    const planner = lesson?.options[0]?.choice;
    expect(planner && { kind: planner.kind, intent: planner.intent, aim: planner.aim }).toEqual({
      kind: "move",
      intent: "reposition",
      aim: { x: 13, y: 1 },
    });
  }, 120_000);
});
