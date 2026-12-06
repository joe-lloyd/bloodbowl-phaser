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

const auth = vi.hoisted(() => {
  const state: { listener: ((user: unknown) => void) | null } = { listener: null };
  return state;
});

const fetches = vi.hoisted(
  () =>
    new Array<{
      resolve: (snapshot: unknown) => void;
      reject: (error: unknown) => void;
    }>()
);

vi.mock("firebase/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof AuthModule>()),
  onAuthStateChanged: (_auth: unknown, listener: (user: unknown) => void) => {
    auth.listener = listener;
    return () => undefined;
  },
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
  fixtureValue(auth.listener)({ uid });
}

function signOut() {
  fixtureValue(auth.listener)(null);
}

beforeEach(async () => {
  vi.resetModules();
  manager = await import("../../../src/game/managers/TeamManager");
  cloud = await import("../../../src/firebase/cloudTeamRepository");
  localStorage.clear();
  auth.listener = null;
  fetches.length = 0;
  vi.stubEnv("VITE_FIREBASE_API_KEY", "test-api-key");
  vi.stubEnv("VITE_FIREBASE_AUTH_DOMAIN", "bloodbowl-test.firebaseapp.com");
  vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "bloodbowl-test");
  vi.stubEnv("VITE_FIREBASE_APP_ID", "1:1:web:1");
});

afterEach(() => {
  manager.setTeamRepository(null);
  vi.unstubAllEnvs();
  localStorage.clear();
});

describe("team library pending", () => {
  it("is pending while the session restores, and settles signed out", () => {
    cloud.connectTeamPersistenceToAuth(() => false);
    expect(manager.isTeamLibraryPending()).toBe(true);

    signOut();
    expect(manager.isTeamLibraryPending()).toBe(false);
  });

  it("stays pending until the signed-in coach's cloud library is installed", async () => {
    cloud.connectTeamPersistenceToAuth(() => false);
    signIn("coach-1");
    expect(manager.isTeamLibraryPending()).toBe(true);

    fixtureValue(fetches[0]).resolve(snapshotOf(cloudTeam("cloud-team")));
    await vi.waitFor(() => {
      expect(manager.isTeamLibraryPending()).toBe(false);
    });
    expect(manager.loadTeams().map((t) => t.id)).toEqual(["cloud-team"]);
  });

  it("marks the library failed, not loaded, when the cloud library cannot be loaded", async () => {
    cloud.connectTeamPersistenceToAuth(() => false);
    signIn("coach-1");
    expect(manager.getTeamLibraryStatus()).toBe("loading");

    fixtureValue(fetches[0]).reject(new Error("offline"));
    await vi.waitFor(() => {
      expect(manager.getTeamLibraryStatus()).toBe("failed");
    });
    expect(manager.isTeamLibraryPending()).toBe(false);
  });

  it("neither shows nor saves to the local library after a signed-in load failed", async () => {
    manager.getLocalRepository().saveTeams([cloudTeam("same-id")]);
    const localBefore = localStorage.getItem("bloodbowl_teams");
    cloud.connectTeamPersistenceToAuth(() => false);
    signIn("coach-1");
    fixtureValue(fetches[0]).reject(new Error("offline"));
    await vi.waitFor(() => {
      expect(manager.getTeamLibraryStatus()).toBe("failed");
    });

    expect(manager.loadTeams()).toEqual([]);
    await expect(manager.saveTeams([cloudTeam("same-id")])).rejects.toBeInstanceOf(
      manager.TeamLibraryUnavailableError
    );
    expect(localStorage.getItem("bloodbowl_teams")).toBe(localBefore);
  });

  it("loads the coach's library when Retry follows a failed load", async () => {
    cloud.connectTeamPersistenceToAuth(() => false);
    signIn("coach-1");
    fixtureValue(fetches[0]).reject(new Error("offline"));
    await vi.waitFor(() => {
      expect(manager.getTeamLibraryStatus()).toBe("failed");
    });

    manager.retryTeamLibrary();
    expect(manager.getTeamLibraryStatus()).toBe("loading");
    expect(fetches).toHaveLength(2);
    fixtureValue(fetches[1]).resolve(snapshotOf(cloudTeam("cloud-team")));
    await vi.waitFor(() => {
      expect(manager.getTeamLibraryStatus()).toBe("loaded");
    });
    expect(manager.loadTeams().map((t) => t.id)).toEqual(["cloud-team"]);
  });

  it("does not reload the library when auth reports the same account again", async () => {
    cloud.connectTeamPersistenceToAuth(() => false);
    signIn("coach-1");
    fixtureValue(fetches[0]).resolve(snapshotOf(cloudTeam("cloud-team")));
    await vi.waitFor(() => {
      expect(manager.getTeamLibraryStatus()).toBe("loaded");
    });

    signIn("coach-1");

    expect(manager.getTeamLibraryStatus()).toBe("loaded");
    expect(fetches).toHaveLength(1);
    expect(manager.loadTeams().map((t) => t.id)).toEqual(["cloud-team"]);
  });

  it("does not restart an in-flight load when auth reports the same account", async () => {
    cloud.connectTeamPersistenceToAuth(() => false);
    signIn("coach-1");
    signIn("coach-1");
    expect(fetches).toHaveLength(1);

    fixtureValue(fetches[0]).resolve(snapshotOf(cloudTeam("cloud-team")));
    await vi.waitFor(() => {
      expect(manager.getTeamLibraryStatus()).toBe("loaded");
    });
  });

  it("has nothing to retry once signed out", () => {
    cloud.connectTeamPersistenceToAuth(() => false);
    signOut();
    manager.retryTeamLibrary();
    expect(fetches).toHaveLength(0);
    expect(manager.getTeamLibraryStatus()).toBe("loaded");
  });

  it("does not let an earlier sign-in's failed fetch settle a newer load", async () => {
    cloud.connectTeamPersistenceToAuth(() => false);
    signIn("coach-a");
    signOut();
    signIn("coach-b");
    expect(fetches).toHaveLength(2);

    fixtureValue(fetches[0]).reject(new Error("coach A's fetch failed late"));
    await settle();
    expect(manager.isTeamLibraryPending()).toBe(true);

    fixtureValue(fetches[1]).resolve(snapshotOf(cloudTeam("b-team")));
    await vi.waitFor(() => {
      expect(manager.isTeamLibraryPending()).toBe(false);
    });
    expect(manager.loadTeams().map((t) => t.id)).toEqual(["b-team"]);
  });

  it("does not install an earlier sign-in's library over a newer one", async () => {
    cloud.connectTeamPersistenceToAuth(() => false);
    signIn("coach-a");
    signOut();
    signIn("coach-b");

    fixtureValue(fetches[1]).resolve(snapshotOf(cloudTeam("b-team")));
    await vi.waitFor(() => {
      expect(manager.isTeamLibraryPending()).toBe(false);
    });
    fixtureValue(fetches[0]).resolve(snapshotOf(cloudTeam("a-team")));
    await settle();

    expect(manager.loadTeams().map((t) => t.id)).toEqual(["b-team"]);
  });

  it("keeps a signed-out coach on the local library when a sign-in fetch lands late", async () => {
    cloud.connectTeamPersistenceToAuth(() => false);
    signIn("coach-a");
    signOut();
    expect(manager.isTeamLibraryPending()).toBe(false);

    fixtureValue(fetches[0]).resolve(snapshotOf(cloudTeam("a-team")));
    await settle();

    expect(manager.isTeamLibraryPending()).toBe(false);
    expect(manager.loadTeams()).toEqual([]);
  });

  it("opens the teams kept on this device when the account cannot be reached", async () => {
    cloud.connectTeamPersistenceToAuth(() => false);
    signIn("coach-1");
    fixtureValue(fetches[0]).resolve(snapshotOf(cloudTeam("cloud-team")));
    await vi.waitFor(() => {
      expect(manager.getTeamLibraryStatus()).toBe("loaded");
    });
    signOut();
    expect(manager.loadTeams()).toEqual([]);

    signIn("coach-1");

    expect(manager.getTeamLibraryStatus()).toBe("loaded");
    expect(manager.loadTeams().map((t) => t.id)).toEqual(["cloud-team"]);
    await settle();
    fixtureValue(fetches[1]).reject(new FirebaseError("unavailable", "offline"));
    await settle();
    expect(manager.getTeamLibraryStatus()).toBe("loaded");
    expect(manager.loadTeams().map((t) => t.id)).toEqual(["cloud-team"]);
  });
});
