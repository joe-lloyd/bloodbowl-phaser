import { fixtureValue } from "../../../src/testing/fixtureValue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as AuthModule from "firebase/auth";
import type * as FirestoreModule from "firebase/firestore";
import type * as Repository from "../../../src/competition/repository";
import type * as DeviceCopies from "../../../src/competition/deviceCopies";
import type * as Auth from "../../../src/firebase/auth";
import type { CompetitionDoc, LeagueDoc } from "../../../src/competition/types";
import { stubFirebaseEnv } from "../../utils/firebaseTestEnv";
import { firebaseDocument } from "../../../src/boundary/firebaseJson";

const { firebaseAuth, firebaseAuthFake } = await vi.hoisted(
  () => import("../../utils/fakeFirebaseAuth")
);

const cloud = vi.hoisted(() => ({ docs: new Map<string, Record<string, unknown>>(), up: true }));

vi.mock("firebase/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof AuthModule>()),
  ...firebaseAuthFake,
}));

vi.mock("firebase/firestore", async (importOriginal) => {
  const actual = await importOriginal<typeof FirestoreModule>();
  const { FirebaseError } = await import("firebase/app");
  const offline = () => Promise.reject(new FirebaseError("unavailable", "The client is offline."));
  const stored = (path: string) => cloud.docs.get(path);
  const snapshot = (path: string) => ({
    exists: () => cloud.docs.has(path),
    data: () => structuredClone(stored(path)),
    metadata: { fromCache: false },
  });
  interface Filter { field: string; value: unknown }
  const matches = (data: Record<string, unknown>, { field, value }: Filter) => {
    const held = data[field];
    return Array.isArray(held) ? held.includes(value) : held === value;
  };
  return {
    ...actual,
    getDoc: (ref: { path: string }) => (cloud.up ? Promise.resolve(snapshot(ref.path)) : offline()),
    query: (ref: { path: string }, ...filters: Filter[]) => ({ path: ref.path, filters }),
    where: (field: string, _op: string, value: unknown) => ({ field, value }),
    getDocsFromServer: (search: { path: string; filters: Filter[] }) =>
      cloud.up
        ? Promise.resolve({
            docs: [...cloud.docs]
              .filter(([path, data]) => path.startsWith(`${search.path}/`) && search.filters.every((filter) => matches(data, filter)))
              .map(([, data]) => ({ data: () => structuredClone(data) })),
          })
        : offline(),
    runTransaction: async (
      _db: unknown,
      work: (tx: { get: (ref: { path: string }) => unknown; set: (ref: { path: string }, data: Record<string, unknown>) => void }) => Promise<unknown>
    ) => {
      if (!cloud.up) return offline();
      const writes: [string, Record<string, unknown>][] = [];
      const result = await work({
        get: (ref) => Promise.resolve(snapshot(ref.path)),
        set: (ref, data) => {
          writes.push([ref.path, structuredClone(data)]);
        },
      });
      for (const [path, data] of writes) cloud.docs.set(path, data);
      return result;
    },
  };
});

let repository: typeof Repository;
let copies: typeof DeviceCopies;
let auth: typeof Auth;

const UID = "coach-1";
const PATH = "leagues/club-season";

function season(): LeagueDoc {
  return {
    id: "club-season",
    type: "league",
    name: "Club League, season 3",
    organizerUid: UID,
    participantUids: [UID],
    status: "active",
    entrants: [],
    fixtures: [],
    standings: [],
    points: { win: 3, draw: 1, loss: 0 },
    createdAt: 1,
    updatedAt: 2,
  };
}

function renamed(name: string) {
  return (latest: CompetitionDoc): CompetitionDoc => ({ ...latest, name, updatedAt: latest.updatedAt + 1 });
}

function goOffline() {
  cloud.up = false;
}

function goOnline() {
  cloud.up = true;
}

function signIn() {
  fixtureValue(firebaseAuth.listener)({ uid: UID, email: "coach@example.com", emailVerified: true });
}

function cloudName(): unknown {
  return cloud.docs.get(PATH)?.["name"];
}

Object.defineProperty(navigator, "onLine", { configurable: true, get: () => cloud.up });

beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  cloud.docs.clear();
  goOnline();
  firebaseAuth.listener = null;
  stubFirebaseEnv();
  repository = await import("../../../src/competition/repository");
  copies = await import("../../../src/competition/deviceCopies");
  auth = await import("../../../src/firebase/auth");
  auth.getCurrentUser();
  signIn();
  cloud.docs.set(PATH, firebaseDocument(season()));
});

afterEach(() => {
  vi.unstubAllEnvs();
  localStorage.clear();
});

describe("signed-in competitions on a device without a connection", () => {
  it("plays a season offline and uploads it when the connection returns", async () => {
    const opened = await repository.getCompetition("league", "club-season");
    expect(opened?.name).toBe("Club League, season 3");

    goOffline();
    const played = await repository.updateCompetition("league", "club-season", renamed("Played offline"));
    expect(played.name).toBe("Played offline");
    const reopened = await repository.getCompetition("league", "club-season");
    const listed = await repository.listCompetitions("league", UID);
    const noTournaments = await repository.listCompetitions("tournament", UID);
    expect(reopened?.name).toBe("Played offline");
    expect(listed.map((league) => league.name)).toEqual(["Played offline"]);
    expect(noTournaments).toEqual([]);
    expect(cloudName()).toBe("Club League, season 3");

    goOnline();
    await copies.uploadDeviceCopies(UID);
    expect(cloudName()).toBe("Played offline");
    expect(copies.waitsForUpload(UID, "league:club-season")).toBe(false);
  });

  it("keeps both copies until the coach picks one when another device changed the season", async () => {
    await repository.getCompetition("league", "club-season");
    goOffline();
    await repository.updateCompetition("league", "club-season", renamed("Phone copy"));
    cloud.docs.set(PATH, firebaseDocument({ ...season(), name: "Laptop copy" }));

    goOnline();
    await copies.uploadDeviceCopies(UID);
    expect(cloudName()).toBe("Laptop copy");
    expect(copies.conflictedKeys()).toBe("league:club-season");

    await copies.keepDeviceCopy("league:club-season");
    expect(cloudName()).toBe("Phone copy");
    expect(copies.conflictedKeys()).toBe("");
  });
});
