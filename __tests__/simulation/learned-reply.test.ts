import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import type { Scenario } from "../../src/types/Scenario";
import { enumerateDecision } from "../../src/simulation/candidates";
import { scorePlayout, tracePlayout } from "../../src/simulation/ai/search";
import { predictReply } from "../../src/simulation/ai/replyModel";
import { REPLY_MODEL } from "../../src/simulation/ai/replyModelWeights";
import { REPLY_INPUTS } from "../../src/simulation/ai/replyFeatures";

const scenario: Scenario = {
  id: "learned-reply",
  name: "Learned reply",
  description: "",
  setup: {
    team1Placements: [
      { playerIndex: 0, x: 12, y: 5, hasBall: true },
      { playerIndex: 1, x: 10, y: 3 },
      { playerIndex: 2, x: 10, y: 7 },
    ],
    team2Placements: [
      { playerIndex: 0, x: 15, y: 5 },
      { playerIndex: 1, x: 15, y: 3 },
    ],
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
  },
};

async function playouts() {
  const game = new HeadlessGame({ scenario, seed: 4 });
  const point = await enumerateDecision(game, null);
  const root = { save: game.matchSave(), since: [] };
  const us = game.ctx.teams[0].id;
  const indices = point.candidates.slice(0, 3).map((_, index) => index);
  return { root, us, indices };
}

describe("the reply value", () => {
  it("traces the same score the played reply gives", async () => {
    const { root, us, indices } = await playouts();
    const pairs = [];
    for (const index of indices)
      for (const seed of [5, 77]) {
        const played = await scorePlayout({ root, us, index, seed });
        const traced = await tracePlayout({ root, us, index, seed });
        pairs.push([played, traced.final]);
      }
    expect(pairs.map(([a, b]) => a === b)).toEqual([true, true, true, true, true, true]);
  }, 60_000);

  it("stops at the end of our turn and adds the model's reply", async () => {
    const { root, us, indices } = await playouts();
    const model = { kind: "linear", bias: 0.25, weights: [] } as const;
    const results = [];
    for (const index of indices) {
      const traced = await tracePlayout({ root, us, index, seed: 5 });
      const learned = await scorePlayout({
        root,
        us,
        index,
        seed: 5,
        reply: { kind: "learned", model },
      });
      const ended = traced.handover?.value;
      results.push(
        ended === undefined
          ? learned === traced.final
          : Math.round((learned - ended) * 1e9) / 1e9
      );
    }
    expect(results).toEqual([true, 0.25, 0.25]);
  }, 60_000);

  it("hands the model one input per named feature", async () => {
    const { root, us } = await playouts();
    const traced = await tracePlayout({ root, us, index: 1, seed: 5 });
    expect(traced.handover?.inputs.length).toBe(REPLY_INPUTS.length);
  }, 60_000);

  it("walks a tree to its leaf", () => {
    const model = {
      kind: "trees",
      base: 0.5,
      trees: [
        [[1, 2.5, 1, 2], [-0.25], [0.75]],
        [[0, 0, 1, 2], [0.125], [-1]],
      ],
    } as const;
    expect([predictReply(model, [0, 3]), predictReply(model, [1, 2])]).toEqual([
      1.375, -0.75,
    ]);
  });

  it("predicts what the fitted trees predicted in Python", () => {
    const cases: [number[], number][] = [
    [[2.196228842105263, 1.0, 0.0, 1.0, 1.0, 0.0, 0.1053, 0.0, 1.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 7.0, 4.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.1667, 0.0, 2.0, 0.0, 1.0, 0.0, 0.0, 0.1053, 6.0, 9.0, 3.0, 0.0, 0.0, 0.0, 1.0, 7.0, 0.0, 1.0, 5.0, 2.0, 2.0, 0.3333, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 3.0, 6.6667, 0.3333, 9.0, 0.0, 0.0, 1.0, 0.0], -0.470141412],
    [[-0.5155319999999999, 1.0, 0.0, -1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.2, 7.0, 3.0, 0.0, 5.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.5, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.6667, 0.9167, 4.0, 4.6667, 0.0, 9.5714, 0.0, 1.0, 0.0, 0.0], 0.008098633],
    [[0.04563947368421056, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.7368, 1.0, 0.0, 0.0, 0.0, 4.0, 6.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.8333, 3.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.7368, 0.0, 0.0, 1.0, 4.0, 0.0, 0.0, 0.0, 3.0, 4.8571, 0.7143, 8.1429, 1.0, 0.0, 0.0, 0.0], -0.312904779],
    ];
    expect(
      cases.map(([inputs]) => Math.round(predictReply(REPLY_MODEL, inputs) * 1e9) / 1e9)
    ).toEqual(cases.map(([, expected]) => expected));
  });
});
