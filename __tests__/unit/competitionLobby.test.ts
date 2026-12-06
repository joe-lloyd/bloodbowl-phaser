import type * as Firestore from "firebase/firestore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { createReadyMadeTeam } from "../../src/simulation/lineups";
import { RosterName, type Team } from "../../src/types/Team";

const writes = vi.hoisted((): unknown[][] => []);

vi.mock("firebase/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof Firestore>()),
  setDoc: (...args: unknown[]) => {
    writes.push(args);
    return Promise.resolve();
  },
  runTransaction: () => Promise.resolve(undefined),
}));

import { createLobby } from "../../src/firebase/lobby";

const team = (id: string): Team => ({
  ...createReadyMadeTeam(RosterName.HUMAN, id, 0xaa2222),
  id,
});

beforeEach(() => {
  writes.length = 0;
  vi.stubEnv("VITE_FIREBASE_API_KEY", "test-api-key");
  vi.stubEnv("VITE_FIREBASE_AUTH_DOMAIN", "bloodbowl-test.firebaseapp.com");
  vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "bloodbowl-test");
  vi.stubEnv("VITE_FIREBASE_APP_ID", "1:1:web:1");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("hosted competition fixtures", () => {
  it("stores fixture context and locks both roster snapshots on the lobby", async () => {
    const context = {
      competitionType: "tournament" as const,
      competitionId: "cup",
      fixtureId: "round-1-match-1",
    };
    const created = await createLobby("host", "Coach", {
      context,
      homeTeam: team("home"),
      awayTeam: team("away"),
    });

    expect(created.competitionContext).toEqual(context);
    expect(fixtureValue(created.players["host"]).team?.id).toBe("home");
    expect(created.fixtureTeams?.away.id).toBe("away");
    expect(created.settings.progressionEnabled).toBe(true);
    expect(fixtureValue(writes[0])[1]).toMatchObject({
      settings: { progressionEnabled: true },
      competitionContext: context,
      fixtureTeams: {
        home: { id: "home" },
        away: { id: "away" },
      },
    });
  });

  it("leaves progression off for a friendly", async () => {
    const created = await createLobby("host", "Coach");
    expect(created.settings.progressionEnabled).toBe(false);
  });
});
