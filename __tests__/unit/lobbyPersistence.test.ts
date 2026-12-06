import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MatchResume } from "../../src/firebase/lobby";
import { serializeGameState } from "../../src/headless/serialization";
import { createInitialState } from "../../src/services/gameService/matchStart";
import { RNGService } from "../../src/services/rng/RNGService";
import { EventBus } from "../../src/services/EventBus";
import { MatchStats } from "../../src/game/progression/MatchStats";
import { GamePhase } from "../../src/types/GameState";
import { TeamBuilder } from "../utils/test-builders";

const transaction = vi.hoisted(() => ({
  get: vi.fn<[ref: string], Promise<{ data: () => unknown }>>(),
  update: vi.fn<[ref: string, data: unknown], undefined>(),
}));
vi.mock("firebase/firestore", async (load) => ({
  ...(await load<typeof import("firebase/firestore")>()),
  doc: vi.fn<[db: unknown, ...path: string[]], string>(() => "lobby-reference"),
  serverTimestamp: vi.fn<[], string>(() => "server-time"),
  runTransaction: vi.fn<
    [db: unknown, work: (tx: typeof transaction) => Promise<void>],
    Promise<void>
  >((_db, work) => work(transaction)),
}));

import { persistMatch } from "../../src/firebase/lobby";

const teams = [
  new TeamBuilder().withId("home").withPlayers(2).build(),
  new TeamBuilder().withId("away").withPlayers(2).build(),
] as const;
const snapshot = serializeGameState(
  createInitialState({ teams: [...teams], startingPhase: GamePhase.SETUP }),
  teams
);

const resumeAt = (applied: number): MatchResume => ({
  applied,
  rng: new RNGService(1).captureState(),
  matchStats: new MatchStats(new EventBus(), [], false).captureState(),
});

const storedAt = (applied: number | undefined) => ({
  data: () => (applied === undefined ? {} : { resume: { applied } }),
});

describe("online match persistence", () => {
  beforeAll(() => {
    vi.stubEnv("VITE_FIREBASE_API_KEY", "test-key");
    vi.stubEnv("VITE_FIREBASE_AUTH_DOMAIN", "test.firebaseapp.com");
    vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "test-project");
    vi.stubEnv("VITE_FIREBASE_APP_ID", "1:1:web:1");
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    { stored: undefined, incoming: 0 },
    { stored: 8, incoming: 8 },
    { stored: 8, incoming: 9 },
  ])(
    "saves a snapshot after $incoming commands over $stored stored",
    async ({ stored, incoming }) => {
      transaction.get.mockResolvedValue(storedAt(stored));
      const resume = resumeAt(incoming);

      await persistMatch("PREGAME", snapshot, resume);

      expect(transaction.get).toHaveBeenCalledWith("lobby-reference");
      expect(transaction.update).toHaveBeenCalledWith("lobby-reference", {
        snapshot,
        resume,
        snapshotAt: "server-time",
      });
    }
  );

  it("refuses to overwrite 8 stored commands with a stale 5", async () => {
    transaction.get.mockResolvedValue(storedAt(8));

    await persistMatch("PREGAME", snapshot, resumeAt(5));

    expect(transaction.update).not.toHaveBeenCalled();
  });
});
