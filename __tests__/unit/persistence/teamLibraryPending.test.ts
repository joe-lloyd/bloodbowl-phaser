import { fixtureValue } from "../../../src/testing/fixtureValue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FirebaseError } from "firebase/app";
import type * as AuthModule from "firebase/auth";
import type * as FirestoreModule from "firebase/firestore";
import { dehydrateTeam } from "../../../src/data/persistence/teamPersistence";
import type * as CloudTeamRepository from "../../../src/firebase/cloudTeamRepository";
import type * as TeamManager from "../../../src/game/managers/TeamManager";
import { type Team } from "../../../src/types/Team";
import { TeamBuilder as TeamTestBuilder } from "../../utils/test-builders";
import { stubFirebaseEnv } from "../../utils/firebaseTestEnv";

const { firebaseAuth, firebaseAuthFake } = await vi.hoisted(
  () => import("../../utils/fakeFirebaseAuth")
);

const fetches = vi.hoisted(
  () =>
    new Array<{
      resolve: (snapshot: unknown) => void;
      reject: (error: unknown) => void;
    }>()
);

vi.mock("firebase/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof AuthModule>()),
  ...firebaseAuthFake,
}));

vi.mock("firebase/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof FirestoreModule>()),
  getDocsFromServer: () =>
    new Promise((resolve, reject) => {
      fetches.push({ resolve, reject });
    }),
}));

let manager: typeof TeamManager;
let cloud: typeof CloudTeamRepository;

function cloudTeam(id: string): Team {
  return new TeamTestBuilder().withId(id).withName(id).build();
}

function snapshotOf(...teams: Team[]) {
  return { docs: teams.map((team) => ({ data: () => dehydrateTeam(team) })) };
}

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function signIn(uid: string) {
  fixtureValue(firebaseAuth.listener)({ uid });
}

function signOut() {
  fixtureValue(firebaseAuth.listener)(null);
}

function connectAsCoach() {
  cloud.connectTeamPersistenceToAuth(() => Promise.resolve(false));
  signIn("coach-1");
}

function resolveFetch(index: number, teams: Team[]) {
  fixtureValue(fetches[index]).resolve(snapshotOf(...teams));
}

function rejectFetch(index: number, error: unknown) {
  fixtureValue(fetches[index]).reject(error);
}

async function untilStatus(status: string) {
  await vi.waitFor(() => {
    expect(manager.getTeamLibraryStatus()).toBe(status);
  });
}

async function untilSettled() {
  await vi.waitFor(() => {
    expect(manager.isTeamLibraryPending()).toBe(false);
  });
}

beforeEach(async () => {
  vi.resetModules();
  manager = await import("../../../src/game/managers/TeamManager");
  cloud = await import("../../../src/firebase/cloudTeamRepository");
  localStorage.clear();
  firebaseAuth.listener = null;
  fetches.length = 0;
  stubFirebaseEnv();
});

afterEach(() => {
  manager.setTeamRepository(null);
  vi.unstubAllEnvs();
  localStorage.clear();
});

describe("team library pending", () => {
  it("is pending while the session restores, and settles signed out", () => {
    cloud.connectTeamPersistenceToAuth(() => Promise.resolve(false));
    expect(manager.isTeamLibraryPending()).toBe(true);

    signOut();
    expect(manager.isTeamLibraryPending()).toBe(false);
  });

  it("stays pending until the signed-in coach's cloud library is installed", async () => {
    connectAsCoach();
    expect(manager.isTeamLibraryPending()).toBe(true);

    resolveFetch(0, [cloudTeam("cloud-team")]);
    await untilSettled();
    expect(manager.loadTeams().map((t) => t.id)).toEqual(["cloud-team"]);
  });

  it("marks the library failed, not loaded, when the cloud library cannot be loaded", async () => {
    connectAsCoach();
    expect(manager.getTeamLibraryStatus()).toBe("loading");

    rejectFetch(0, new Error("offline"));
    await untilStatus("failed");
    expect(manager.isTeamLibraryPending()).toBe(false);
  });

  it("neither shows nor saves to the local library after a signed-in load failed", async () => {
    manager.getLocalRepository().saveTeams([cloudTeam("same-id")]);
    const localBefore = localStorage.getItem("bloodbowl_teams");
    connectAsCoach();
    rejectFetch(0, new Error("offline"));
    await untilStatus("failed");

    expect(manager.loadTeams()).toEqual([]);
    await expect(manager.saveTeams([cloudTeam("same-id")])).rejects.toBeInstanceOf(
      manager.TeamLibraryUnavailableError
    );
    expect(localStorage.getItem("bloodbowl_teams")).toBe(localBefore);
  });

  it("loads the coach's library when Retry follows a failed load", async () => {
    connectAsCoach();
    rejectFetch(0, new Error("offline"));
    await untilStatus("failed");

    manager.retryTeamLibrary();
    expect(manager.getTeamLibraryStatus()).toBe("loading");
    expect(fetches).toHaveLength(2);
    resolveFetch(1, [cloudTeam("cloud-team")]);
    await untilStatus("loaded");
    expect(manager.loadTeams().map((t) => t.id)).toEqual(["cloud-team"]);
  });

  it("does not reload the library when auth reports the same account again", async () => {
    connectAsCoach();
    resolveFetch(0, [cloudTeam("cloud-team")]);
    await untilStatus("loaded");

    signIn("coach-1");

    expect(manager.getTeamLibraryStatus()).toBe("loaded");
    expect(fetches).toHaveLength(1);
    expect(manager.loadTeams().map((t) => t.id)).toEqual(["cloud-team"]);
  });

  it("does not restart an in-flight load when auth reports the same account", async () => {
    connectAsCoach();
    signIn("coach-1");
    expect(fetches).toHaveLength(1);

    resolveFetch(0, [cloudTeam("cloud-team")]);
    await untilStatus("loaded");
  });

  it("has nothing to retry once signed out", () => {
    cloud.connectTeamPersistenceToAuth(() => Promise.resolve(false));
    signOut();
    manager.retryTeamLibrary();
    expect(fetches).toHaveLength(0);
    expect(manager.getTeamLibraryStatus()).toBe("loaded");
  });

  it("does not let an earlier sign-in's failed fetch settle a newer load", async () => {
    cloud.connectTeamPersistenceToAuth(() => Promise.resolve(false));
    signIn("coach-a");
    signOut();
    signIn("coach-b");
    expect(fetches).toHaveLength(2);

    rejectFetch(0, new Error("coach A's fetch failed late"));
    await settle();
    expect(manager.isTeamLibraryPending()).toBe(true);

    resolveFetch(1, [cloudTeam("b-team")]);
    await untilSettled();
    expect(manager.loadTeams().map((t) => t.id)).toEqual(["b-team"]);
  });

  it("does not install an earlier sign-in's library over a newer one", async () => {
    cloud.connectTeamPersistenceToAuth(() => Promise.resolve(false));
    signIn("coach-a");
    signOut();
    signIn("coach-b");

    resolveFetch(1, [cloudTeam("b-team")]);
    await untilSettled();
    resolveFetch(0, [cloudTeam("a-team")]);
    await settle();

    expect(manager.loadTeams().map((t) => t.id)).toEqual(["b-team"]);
  });

  it("keeps a signed-out coach on the local library when a sign-in fetch lands late", async () => {
    cloud.connectTeamPersistenceToAuth(() => Promise.resolve(false));
    signIn("coach-a");
    signOut();
    expect(manager.isTeamLibraryPending()).toBe(false);

    resolveFetch(0, [cloudTeam("a-team")]);
    await settle();

    expect(manager.isTeamLibraryPending()).toBe(false);
    expect(manager.loadTeams()).toEqual([]);
  });

  it("opens the teams kept on this device when the account cannot be reached", async () => {
    connectAsCoach();
    resolveFetch(0, [cloudTeam("cloud-team")]);
    await untilStatus("loaded");
    signOut();
    expect(manager.loadTeams()).toEqual([]);

    signIn("coach-1");

    expect(manager.getTeamLibraryStatus()).toBe("loaded");
    expect(manager.loadTeams().map((t) => t.id)).toEqual(["cloud-team"]);
    await settle();
    rejectFetch(1, new FirebaseError("unavailable", "offline"));
    await settle();
    expect(manager.getTeamLibraryStatus()).toBe("loaded");
    expect(manager.loadTeams().map((t) => t.id)).toEqual(["cloud-team"]);
  });
});
