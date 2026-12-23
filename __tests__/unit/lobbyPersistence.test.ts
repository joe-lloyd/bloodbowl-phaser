import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MatchResume } from "../../src/firebase/lobby";
import { serializeGameState } from "../../src/headless/serialization";
import { createInitialState } from "../../src/services/gameService/matchStart";
import { RNGService } from "../../src/services/rng/RNGService";
import { EventBus } from "../../src/services/EventBus";
import { MatchStats } from "../../src/game/progression/MatchStats";
import { GamePhase } from "../../src/types/GameState";
import { TeamBuilder } from "../utils/test-builders";
import { registerFirebaseEnv } from "../utils/firebase-env";

const transaction = vi.hoisted(() => ({
  get: vi.fn<(...args: [ref: string]) => Promise<{ data: () => unknown }>>(),
  set: vi.fn<(...args: [ref: string, data: unknown]) => undefined>(),
}));
vi.mock("firebase/firestore", async (load) => ({
  ...(await load<typeof import("firebase/firestore")>()),
  doc: vi.fn<(...args: [db: unknown, ...path: string[]]) => string>(() => "lobby-reference"),
  serverTimestamp: vi.fn<(...args: []) => string>(() => "server-time"),
  runTransaction: vi.fn<(...args: [db: unknown, work: (tx: typeof transaction) => Promise<void>]) => Promise<void>>((_db, work) => work(transaction)),
}));

import { persistMatch } from "../../src/firebase/matchSaves";
import { readMatchSave, readSavedCount } from "../../src/boundary/onlineMatchSave";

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
  data: () => (applied === undefined ? undefined : { applied }),
});

describe("online match persistence", () => {
  registerFirebaseEnv();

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

      const written = transaction.set.mock.calls[0]?.[1];
      expect(readSavedCount(written)).toBe(incoming);
      expect(readMatchSave(written)).toEqual({ snapshot, resume });
    }
  );

  it("counts the commands still to replay when it judges what is stale", async () => {
    transaction.get.mockResolvedValue(storedAt(undefined));
    const replay = [{ type: "end-turn" as const }, { type: "end-turn" as const }];
    await persistMatch("PREGAME", snapshot, { ...resumeAt(4), replay });

    expect(readSavedCount(transaction.set.mock.calls[0]?.[1])).toBe(6);
  });

  it("refuses to overwrite 8 stored commands with a stale 5", async () => {
    transaction.get.mockResolvedValue(storedAt(8));

    await persistMatch("PREGAME", snapshot, resumeAt(5));

    expect(transaction.set).not.toHaveBeenCalled();
  });
});
