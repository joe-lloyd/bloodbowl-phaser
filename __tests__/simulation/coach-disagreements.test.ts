import { describe, expect, it } from "vitest";
import { sampleBoards } from "../../scripts/coach/disagreements/boards";
import { bucketsOf } from "../../scripts/coach/disagreements/buckets";
import { groupsOf, disagreementsOf } from "../../scripts/coach/disagreements/groups";
import { teach } from "../../scripts/coach/disagreements/teacher";
import { tacticalGame } from "../../scripts/coach/policy-lab/fixtures";
import type { PlayerPlacement } from "../../src/types/Scenario";

const exposedCarrier: PlayerPlacement[][] = [
  [
    { playerIndex: 0, x: 10, y: 5, hasBall: true },
    { playerIndex: 1, x: 8, y: 3 },
    { playerIndex: 2, x: 8, y: 7 },
    { playerIndex: 3, x: 7, y: 5 },
  ],
  [
    { playerIndex: 0, x: 11, y: 4 },
    { playerIndex: 1, x: 11, y: 6 },
    { playerIndex: 2, x: 13, y: 5 },
    { playerIndex: 3, x: 14, y: 8 },
  ],
];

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
  it("records a clear disagreement where the search moves a support player before the marked carrier", async () => {
    const lesson = await teach(rootOf(exposedCarrier, 3, false), budget);
    expect(lesson?.clear).toBe(true);
    expect(lesson?.best).toBe(2);
    expect(lesson?.gap).toBeCloseTo(0.1716, 4);
    expect(lesson?.se).toBeCloseTo(0.0694, 4);
    const { team, ...board } = lesson?.situation ?? { team: { players: [] } };
    expect(board).toEqual({
      ball: "ours",
      carrierToGoal: 9,
      lead: 0,
      half: 1,
      turnsLeft: 3,
      rerolls: 1,
      acted: 0,
      toAct: 4,
    });
    expect(bucketsOf([team])).toEqual([
      [
        "Mean MA 5.5 to 6.1",
        "Mean ST 3 to 3.25",
        "Mean AV 8.9 or more",
        "No Dodge",
        "No big guy, ST 5+",
        "No passer, PA 3+ or Pass",
        "No Stunty",
      ],
    ]);
    expect(lesson?.options.map((o) => ({ ...o.choice, price: Math.round(o.choice.price) }))).toEqual([
      { kind: "move", intent: "carrier", price: 94, rolls: ["dodge 3+"], carrier: true, from: { x: 10, y: 5 }, aim: { x: 12, y: 2 } },
      { kind: "move", intent: "reposition", price: 6, rolls: [], carrier: false, from: { x: 8, y: 3 }, aim: { x: 13, y: 3 } },
      { kind: "move", intent: "reposition", price: 6, rolls: [], carrier: false, from: { x: 7, y: 5 }, aim: { x: 13, y: 3 } },
      { kind: "move", intent: "reposition", price: 4, rolls: [], carrier: false, from: { x: 8, y: 7 }, aim: { x: 9, y: 4 } },
    ]);
    const matches = lesson ? [{ seed: 1, gameType: "sevens" as const, declarations: 1, skipped: 0, lessons: [lesson] }] : [];
    expect(groupsOf(disagreementsOf(matches)).map(({ label, count }) => ({ label, count }))).toEqual([
      { label: "The planner moves the carrier; the search moves a support player. We hold the ball, 3+ players still to act", count: 1 },
    ]);
  }, 60_000);

  it("keeps no disagreement on the last turn of the game, where every option scores the same", async () => {
    const lesson = await teach(rootOf(lastTurn, 6, true), budget);
    expect(lesson?.clear).toBe(false);
    expect(lesson?.options[0]?.choice.kind).toBe("hand-off");
  }, 60_000);

  it("records the move the Halfling planner made, priced with its roster's own weights", async () => {
    const { boards } = await sampleBoards({ gameType: "street-bowl", seed: 46, pairing: 11, perGame: 4 });
    const second = boards[1];
    const lesson = second ? await teach(second, { samples: 1, options: 2, seed: 1 }) : null;
    const planner = lesson?.options[0]?.choice;
    expect(planner && { kind: planner.kind, intent: planner.intent, aim: planner.aim }).toEqual({
      kind: "move",
      intent: "reposition",
      aim: { x: 9, y: 2 },
    });
  }, 120_000);
});
