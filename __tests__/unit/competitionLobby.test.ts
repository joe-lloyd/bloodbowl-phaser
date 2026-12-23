import type * as Firestore from "firebase/firestore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { createReadyMadeTeam } from "../../src/simulation/lineups";
import { RosterName, type Team } from "../../src/types/Team";
import { stubFirebaseEnv } from "../utils/firebaseTestEnv";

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
import { readLobby } from "../../src/boundary/firebaseLobby";

const team = (id: string): Team => ({
  ...createReadyMadeTeam(RosterName.HUMAN, id, 0xaa2222),
  id,
});

beforeEach(() => {
  writes.length = 0;
  stubFirebaseEnv();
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
    const read = readLobby(fixtureValue(writes[0])[1]);
    expect(read).toMatchObject({
      settings: { progressionEnabled: true },
      competitionContext: context,
      fixtureTeams: { home: { id: "home" }, away: { id: "away" } },
    });
    expect(read.players["host"]?.team).toEqual(read.fixtureTeams?.home);
  });

  it("leaves progression off for a friendly", async () => {
    const created = await createLobby("host", "Coach");
    expect(created.settings.progressionEnabled).toBe(false);
  });
});
