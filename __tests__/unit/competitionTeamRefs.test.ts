import type * as Auth from "firebase/auth";
import type * as Firestore from "firebase/firestore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { type CompetitionEntrant } from "../../src/competition/types";
import { type Team, RosterName } from "../../src/types/Team";
import { createPlayer, type Player } from "../../src/types/Player";
import { createReadyMadeTeam } from "../../src/simulation/lineups";

const firebase = vi.hoisted(
  (): { notify?: (user: unknown) => void; documents: Map<string, unknown> } => ({
    documents: new Map(),
  })
);

vi.mock("firebase/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof Auth>()),
  onAuthStateChanged: (_auth: unknown, listener: (user: unknown) => void) => {
    firebase.notify = listener;
    return () => undefined;
  },
}));

vi.mock("firebase/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof Firestore>()),
  getDoc: (reference: { path: string }) => {
    const data = firebase.documents.get(reference.path);
    return Promise.resolve({ exists: () => data !== undefined, data: () => data });
  },
}));

import {
  loadTeams,
  saveTeams,
  setTeamRepository,
} from "../../src/game/managers/TeamManager";
import {
  fetchEntrantTeam,
  refreshEntrantDisplays,
} from "../../src/competition/teamRefs";
import { getCurrentUser } from "../../src/firebase/auth";
import {
  applyAdvancement,
  eligibleSkills,
} from "../../src/game/progression/progression";
import { getRosterByRosterName } from "../../src/data/RosterTemplates";

function signedInAs(uid: string | null): void {
  getCurrentUser();
  fixtureValue(firebase.notify)(
    uid === null
      ? null
      : { uid, displayName: null, email: null, emailVerified: true, photoURL: null }
  );
}

function storeCloudTeam(ownerUid: string, team: Team): void {
  firebase.documents.set(`users/${ownerUid}/teams/${team.id}`, team);
}

const cloudTeam = (id: string, name: string): Team => ({
  ...createReadyMadeTeam(RosterName.HUMAN, name, 0x335577),
  id,
});

function team(overrides: Partial<Team> = {}): Team {
  return {
    id: "home",
    name: "HOME",
    rosterName: "Human",
    players: [],
    wins: 0,
    draws: 0,
    losses: 0,
    touchdowns: 0,
    ...overrides,
  } as unknown as Team;
}

function localEntrant(
  overrides: Partial<CompetitionEntrant> = {}
): CompetitionEntrant {
  return {
    id: "e1",
    teamId: "home",
    ownerUid: null,
    name: "Home (stale)",
    rosterName: "Human",
    seed: 1,
    ...overrides,
  };
}

const primaryOf = (player: Player) => player.primary ?? [];

beforeEach(() => {
  localStorage.clear();
  setTeamRepository(null);
  firebase.documents.clear();
  vi.stubEnv("VITE_FIREBASE_API_KEY", "test-api-key");
  vi.stubEnv("VITE_FIREBASE_AUTH_DOMAIN", "bloodbowl-test.firebaseapp.com");
  vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "bloodbowl-test");
  vi.stubEnv("VITE_FIREBASE_APP_ID", "1:1:web:1");
  signedInAs(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const copied = () =>
  localEntrant({ id: "coach:mallory:home", ownerUid: "mallory", name: "Mallory's entry" });

describe("another coach's entrant that names one of your team ids", () => {
  it("never loads or relabels your own team for it", async () => {
    signedInAs("amy");
    await saveTeams([team({ name: "Amy's Team" })]);
    storeCloudTeam("mallory", cloudTeam("home", "Mallory's Team"));

    const fetched = await fetchEntrantTeam(copied());
    expect(fetched?.name).toBe("Mallory's Team");
    const competition = {
      id: "c1",
      type: "league" as const,
      name: "League",
      organizerUid: "amy",
      participantUids: ["mallory"],
      status: "active" as const,
      entrants: [copied()],
      fixtures: [],
      standings: [],
      points: { win: 3, draw: 1, loss: 0 },
      createdAt: 0,
      updatedAt: 0,
    };
    expect(refreshEntrantDisplays(competition).entrants[0]?.name).toBe("Mallory's entry");
  });
});

describe("fetchEntrantTeam", () => {
  it("resolves an entrant through this coach's own team library", async () => {
    await saveTeams([team()]);
    const resolved = await fetchEntrantTeam(localEntrant());
    expect(resolved?.id).toBe("home");
  });

  it("resolves another coach's entrant by reading that coach's team", async () => {
    signedInAs("amy");
    storeCloudTeam("coach-1", cloudTeam("away", "Away Live"));
    const resolved = await fetchEntrantTeam(
      localEntrant({
        id: "e2",
        teamId: "away",
        ownerUid: "coach-1",
      })
    );
    expect(resolved?.name).toBe("Away Live");
  });

  it("returns null when the entrant's team cannot be found anywhere", async () => {
    const resolved = await fetchEntrantTeam(
      localEntrant({ teamId: "missing" })
    );
    expect(resolved).toBeNull();
  });

  it("a skill gained after round one is present when round two's entrant is resolved", async () => {
    const roster = getRosterByRosterName(RosterName.HUMAN);
    const homeTeam = team({ rosterName: RosterName.HUMAN });
    homeTeam.players = [createPlayer(fixtureValue(roster.playerTemplates[0]), "home", 1)];
    await saveTeams([homeTeam]);

    const afterRoundOne = fixtureValue(loadTeams().find(
      (candidate) => candidate.id === "home"
    ));
    const player = afterRoundOne.players[0];
    fixtureValue(player).spp = 1000;
    const skill = fixtureValue(eligibleSkills(fixtureValue(player), primaryOf(fixtureValue(player)))[0]);
    applyAdvancement(fixtureValue(player), { kind: "chosen-primary", skill });
    await saveTeams([afterRoundOne]);

    const roundTwoTeam = await fetchEntrantTeam(localEntrant());
    const roundTwoPlayer = roundTwoTeam?.players[0];
    expect(roundTwoPlayer?.skills.some((s) => s.type === skill)).toBe(true);
    expect(roundTwoPlayer?.advancements).toHaveLength(1);
  });
});

describe("refreshEntrantDisplays", () => {
  it("refreshes a local entrant's cached name from the live team", () => {
    const renamed = team({ name: "New Name" });
    const competition = {
      id: "c1",
      type: "league" as const,
      name: "League",
      organizerUid: null,
      participantUids: [],
      status: "active" as const,
      entrants: [localEntrant()],
      fixtures: [],
      standings: [],
      points: { win: 3, draw: 1, loss: 0 },
      createdAt: 0,
      updatedAt: 0,
    };

    const refreshed = refreshEntrantDisplays(competition, [renamed]);
    expect(fixtureValue(refreshed.entrants[0]).name).toBe("New Name");
  });
});
