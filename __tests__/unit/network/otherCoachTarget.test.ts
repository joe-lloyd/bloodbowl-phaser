import { describe, expect, it } from "vitest";
import { otherCoachTarget } from "../../../src/network/otherCoachTarget";
import type { HeadlessCommand } from "../../../src/headless/protocol";
import { createTestPlayer } from "../../fixtures/players";

const players = [
  createTestPlayer({ id: "actor", gridPosition: { x: 10, y: 5 } }),
  createTestPlayer({ id: "a", gridPosition: { x: 11, y: 5 } }),
  createTestPlayer({ id: "b", gridPosition: { x: 11, y: 6 } }),
  createTestPlayer({ id: "off-pitch" }),
];
const byId = (id: string) => players.find((player) => player.id === id);

describe("otherCoachTarget", () => {
  it.each<[string, HeadlessCommand, ReturnType<typeof otherCoachTarget>]>([
    ["a block marks the defender", { type: "block", attackerId: "actor", defenderId: "a" }, { from: { x: 10, y: 5 }, targets: [{ x: 11, y: 5 }] }],
    [
      "a Multiple Block marks both defenders",
      { type: "multiple-block", attackerId: "actor", defender1Id: "a", defender2Id: "b" },
      { from: { x: 10, y: 5 }, targets: [{ x: 11, y: 5 }, { x: 11, y: 6 }] },
    ],
    ["a pass marks the aimed square", { type: "pass", playerId: "actor", x: 15, y: 8 }, { from: { x: 10, y: 5 }, targets: [{ x: 15, y: 8 }] }],
    ["a hand-off marks the receiver", { type: "handoff", playerId: "actor", targetId: "b" }, { from: { x: 10, y: 5 }, targets: [{ x: 11, y: 6 }] }],
    ["a move marks nothing", { type: "move", playerId: "actor", path: [{ x: 11, y: 4 }] }, null],
    ["a target off the pitch marks nothing", { type: "block", attackerId: "actor", defenderId: "off-pitch" }, null],
  ])("%s", (_, command, expected) => {
    expect(otherCoachTarget(command, byId)).toEqual(expected);
  });
});
