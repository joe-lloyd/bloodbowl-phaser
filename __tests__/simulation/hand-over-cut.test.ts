import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { type Scenario } from "../../src/types/Scenario";
import { enumerateDecision } from "../../src/simulation/candidates";
import { type Board } from "../../src/simulation/ai/board";
import { scorePlayout } from "../../src/simulation/ai/search";
import type { SearchRequest } from "../../src/simulation/ai/searchWorker";
import { createWorkerSearchCoach } from "../../src/simulation/ai/workerSearchCoach";
import { createCoachRng } from "../../src/simulation/rng";

const scenario: Scenario = {
  id: "hand-over",
  name: "Hand-over",
  description: "",
  setup: {
    team1Placements: [
      { playerIndex: 0, x: 12, y: 5 },
      { playerIndex: 1, x: 10, y: 3 },
      { playerIndex: 2, x: 10, y: 7 },
    ],
    team2Placements: [
      { playerIndex: 0, x: 13, y: 5 },
      { playerIndex: 1, x: 15, y: 3 },
    ],
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
    ballPosition: { x: 14, y: 5 },
  },
};

async function moveDeclared() {
  const game = new HeadlessGame({ scenario, seed: 1 });
  const { candidates } = await enumerateDecision(game, null);
  const index = candidates.findIndex(({ label }) => label.endsWith("declares move"));
  return { game, root: { save: game.matchSave(), since: [] }, index };
}

describe("cutting a playout at the hand-over", () => {
  it("stops when our turn passes and scores the opponent's first board", async () => {
    const { root, index } = await moveDeclared();
    const seen: (string | null)[] = [];
    const score = await scorePlayout({
      root,
      us: "team1",
      index,
      seed: 5,
      handOver: (board: Board) => {
        seen.push(board.gs.getState().activeTeamId);
        return 42;
      },
    });

    expect(score).toBe(42);
    expect(seen).toEqual(["team2"]);
  });

  it("plays the reply as before when the hand-over scorer passes", async () => {
    const { root, index } = await moveDeclared();
    const plain = await scorePlayout({ root, us: "team1", index, seed: 5 });
    const passed = await scorePlayout({
      root,
      us: "team1",
      index,
      seed: 5,
      handOver: () => null,
    });

    expect(passed).toBe(plain);
  });

  it("asks the search workers to cut when the budget says so", async () => {
    const { game } = await moveDeclared();
    const asked: (boolean | undefined)[] = [];
    const worker = Object.assign(new EventTarget(), {
      postMessage(request: SearchRequest) {
        asked.push(request.cutAtHandOver);
        const scores = request.jobs.map(() => 0);
        worker.dispatchEvent(new MessageEvent("message", { data: { id: request.id, scores } }));
      },
      terminate: () => undefined,
    });
    const coach = createWorkerSearchCoach({
      budget: { samples: 1, options: 2, cutAtHandOver: true },
      createWorker: () => worker,
    });
    const point = await enumerateDecision(game, null);
    await coach.choose({ game, snapshot: game.snapshot(), point, rng: createCoachRng(1) });

    expect(asked.length).toBeGreaterThan(0);
    expect(new Set(asked)).toEqual(new Set([true]));
  });
});
