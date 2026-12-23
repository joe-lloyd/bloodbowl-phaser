import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as AuthModule from "firebase/auth";
import type * as FirestoreModule from "firebase/firestore";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { firebaseDocument } from "../../../src/boundary/firebaseJson";
import { pack } from "../../../src/boundary/packed";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { SCENARIOS } from "../../../src/data/scenarios";
import { saveAt } from "../../utils/matchResume";
import { stubFirebaseEnv } from "../../utils/firebaseTestEnv";

const { firebaseAuth, firebaseAuthFake } = await vi.hoisted(
  () => import("../../utils/fakeFirebaseAuth")
);

const cloud = vi.hoisted(() => ({
  saved: new Map<string, unknown>(),
  writes: new Array<unknown>(),
}));

interface Reference {
  readonly path: string;
}

vi.mock("firebase/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof AuthModule>()),
  ...firebaseAuthFake,
}));

vi.mock("firebase/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof FirestoreModule>()),
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  getDoc: ({ path }: Reference) =>
    Promise.resolve({
      exists: () => cloud.saved.has(path),
      data: () => cloud.saved.get(path),
    }),
  setDoc: ({ path }: Reference, data: Record<string, unknown>) => {
    cloud.writes.push(data["savedAt"]);
    cloud.saved.set(path, data);
    return Promise.resolve();
  },
  deleteDoc: ({ path }: Reference) => {
    cloud.saved.delete(path);
    return Promise.resolve();
  },
}));

const CLOUD_PATH = "users/coach/saved-matches/match";
const OLDER_PATH = "users/coach/saved-matches/local";

const scrimmage = fixtureValue(
  SCENARIOS.find((scenario) => scenario.id === "basic-scrimmage")
);

const matchSave = (savedAt: number) =>
  saveAt(new HeadlessGame({ scenario: scrimmage, seed: 5 }), savedAt);

async function connected() {
  const saves = await import("../../../src/game/persistence/MatchSaveRepository");
  const { connectMatchSavePersistenceToAuth } = await import(
    "../../../src/firebase/cloudMatchSaveRepository"
  );
  connectMatchSavePersistenceToAuth();
  return saves;
}

type Saves = Awaited<ReturnType<typeof connected>>;

async function signIn(saves: Saves): Promise<void> {
  const changed = new Promise<void>((resolve) => {
    const stop = saves.subscribeToMatchSaveChanges(() => {
      stop();
      resolve();
    });
  });
  fixtureValue(firebaseAuth.listener)({ uid: "coach" });
  await changed;
}

async function sentOneSaveAndHoldTheNext(saves: Saves): Promise<void> {
  await signIn(saves);
  vi.useFakeTimers();
  saves.writeMatchSave(matchSave(1));
  await vi.advanceTimersByTimeAsync(0);
  saves.writeMatchSave(matchSave(2));
}

describe("cloud match save", () => {
  beforeEach(() => {
    vi.resetModules();
    cloud.saved.clear();
    cloud.writes.length = 0;
    localStorage.clear();
    sessionStorage.clear();
    stubFirebaseEnv();
  });

  afterEach(() => {
    firebaseAuth.listener?.(null);
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("saves locally on every write and to the cloud at most every 20 s", async () => {
    const saves = await connected();
    await sentOneSaveAndHoldTheNext(saves);
    saves.writeMatchSave(matchSave(3));

    expect(saves.getLocalMatchSaveRepository().read()?.savedAt).toBe(3);
    expect(cloud.writes).toEqual([1]);

    await vi.advanceTimersByTimeAsync(20_000);
    expect(cloud.writes).toEqual([1, 3]);
  });

  it("sends a waiting save as soon as the page is hidden", async () => {
    const saves = await connected();
    await sentOneSaveAndHoldTheNext(saves);

    dispatchEvent(new Event("pagehide"));

    expect(cloud.writes).toEqual([1, 2]);
  });

  it("drops a waiting save on sign-out and writes it back on the next sign-in", async () => {
    const saves = await connected();
    await sentOneSaveAndHoldTheNext(saves);

    fixtureValue(firebaseAuth.listener)(null);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(cloud.writes).toEqual([1]);

    vi.useRealTimers();
    await signIn(saves);
    await vi.waitFor(() => {
      expect(cloud.writes).toEqual([1, 2]);
    });
  });

  it.each([
    { newer: "an older app's save", unpacked: 7, packed: 6 },
    { newer: "a packed save", unpacked: 6, packed: 7 },
  ])("copies $newer to this device without writing it back", async ({ unpacked, packed }) => {
    cloud.saved.set(OLDER_PATH, firebaseDocument(matchSave(unpacked)));
    cloud.saved.set(CLOUD_PATH, { savedAt: packed, ...pack(matchSave(packed)) });
    const saves = await connected();
    await signIn(saves);

    const { savedAt: _, ...copied } = fixtureValue(saves.getLocalMatchSaveRepository().read());
    const { savedAt: __, ...original } = matchSave(7);
    expect(copied).toEqual(original);
    expect(saves.getLocalMatchSaveRepository().read()?.savedAt).toBe(7);
    expect(cloud.writes).toEqual([]);
  });

  it("ignores a damaged packed save and keeps the older copy", async () => {
    cloud.saved.set(OLDER_PATH, firebaseDocument(matchSave(3)));
    cloud.saved.set(CLOUD_PATH, { savedAt: 9, ...pack(matchSave(9)), sum: "00000000" });
    const saves = await connected();
    await signIn(saves);

    expect(saves.getLocalMatchSaveRepository().read()?.savedAt).toBe(3);
  });
});
