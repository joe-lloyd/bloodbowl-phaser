import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as AuthModule from "firebase/auth";
import type * as FirestoreModule from "firebase/firestore";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { firebaseDocument } from "../../../src/boundary/firebaseJson";
import { z } from "zod";
import { pack, unpack } from "../../../src/boundary/packed";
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
  onWrite: (_path: string): void => undefined,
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
    try {
      cloud.onWrite(path);
    } catch (error) {
      return Promise.reject(new Error("refused", { cause: error }));
    }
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
const OTHER_PATH = "users/coach/saved-matches/other";

const scrimmage = fixtureValue(
  SCENARIOS.find((scenario) => scenario.id === "basic-scrimmage")
);

const matchSave = (savedAt: number, seed = 5) =>
  saveAt(new HeadlessGame({ scenario: scrimmage, seed }), savedAt);

const LEAGUE = 5;
const FRIENDLY = 6;
const leagueInAccount = () => ({ savedAt: 20, ...pack(matchSave(20, LEAGUE)) });
const packedCopy = z.looseObject({ packed: z.string(), sum: z.string() });
const seededSave = z.object({ rng: z.object({ initialSeed: z.number() }) });
const seedAt = (path: string) =>
  seededSave.parse(unpack(packedCopy.parse(cloud.saved.get(path)))).rng.initialSeed;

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
    cloud.onWrite = () => undefined;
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

const onDevice = (saves: Saves) => saves.getLocalMatchSaveRepository().read()?.rng.initialSeed;
const offered = (saves: Saves) => [saves.readMatchSave()?.savedAt, saves.getOtherMatchDescription()?.savedAt];

async function friendlyHereLeagueInAccount(): Promise<Saves> {
  cloud.saved.set(CLOUD_PATH, leagueInAccount());
  const saves = await connected();
  saves.getLocalMatchSaveRepository().write(matchSave(10, FRIENDLY));
  return saves;
}

describe("two different saved matches", () => {
  beforeEach(() => {
    vi.resetModules();
    cloud.saved.clear();
    cloud.writes.length = 0;
    cloud.onWrite = () => undefined;
    localStorage.clear();
    stubFirebaseEnv();
  });

  afterEach(() => {
    firebaseAuth.listener?.(null);
    vi.unstubAllEnvs();
  });

  it("offers both, and stores this device's match in the account before it takes the newer one", async () => {
    const saves = await friendlyHereLeagueInAccount();
    const held: unknown[] = [];
    cloud.onWrite = (path) => {
      held.push([path, onDevice(saves)]);
    };
    await signIn(saves);
    expect(offered(saves)).toEqual([20, 10]);
    await vi.waitFor(() => {
      expect(onDevice(saves)).toBe(LEAGUE);
    });
    expect(held).toEqual([[OTHER_PATH, FRIENDLY]]);
    expect([seedAt(CLOUD_PATH), seedAt(OTHER_PATH)]).toEqual([LEAGUE, FRIENDLY]);
  });

  it("leaves this device's match alone when the account cannot store it", async () => {
    const saves = await friendlyHereLeagueInAccount();
    const failed = new Promise<void>((resolve) => {
      cloud.onWrite = () => {
        resolve();
        throw new Error("offline");
      };
    });
    await signIn(saves);
    await failed;
    await vi.waitFor(() => {
      expect(offered(saves)).toEqual([20, 10]);
    });
    expect(onDevice(saves)).toBe(FRIENDLY);
  });

  it("swaps them when the coach resumes the other one, on the next device too", async () => {
    const saves = await friendlyHereLeagueInAccount();
    await signIn(saves);
    await vi.waitFor(() => {
      expect(onDevice(saves)).toBe(LEAGUE);
    });

    saves.switchToOtherMatch();

    expect(saves.readMatchSave()?.rng.initialSeed).toBe(FRIENDLY);
    expect(saves.getOtherMatchDescription()?.savedAt).toBe(20);
    expect(onDevice(saves)).toBe(FRIENDLY);
    await vi.waitFor(() => {
      expect([seedAt(CLOUD_PATH), seedAt(OTHER_PATH)]).toEqual([FRIENDLY, LEAGUE]);
    });
  });

  it("forgets only the one the coach discards", async () => {
    const saves = await friendlyHereLeagueInAccount();
    await signIn(saves);
    await vi.waitFor(() => {
      expect(cloud.saved.has(OTHER_PATH)).toBe(true);
    });
    saves.discardOtherMatch();
    expect(offered(saves)).toEqual([20, undefined]);
    expect([...cloud.saved.keys()]).toEqual([CLOUD_PATH]);
  });

  it("keeps the other one when the current one ends, and makes it current at the next sign-in", async () => {
    const saves = await friendlyHereLeagueInAccount();
    await signIn(saves);
    await vi.waitFor(() => {
      expect(onDevice(saves)).toBe(LEAGUE);
    });
    saves.clearMatchSave();
    expect(offered(saves)).toEqual([undefined, 10]);
    expect([...cloud.saved.keys()]).toEqual([OTHER_PATH]);

    fixtureValue(firebaseAuth.listener)(null);
    await signIn(saves);
    expect(offered(saves)).toEqual([10, undefined]);
    await vi.waitFor(() => {
      expect([...cloud.saved.keys()]).toEqual([CLOUD_PATH]);
    });
    expect(onDevice(saves)).toBe(FRIENDLY);
  });

  it("asks nothing about two copies of one match", async () => {
    cloud.saved.set(CLOUD_PATH, leagueInAccount());
    const saves = await connected();
    saves.getLocalMatchSaveRepository().write(matchSave(10, LEAGUE));
    await signIn(saves);
    expect(offered(saves)).toEqual([20, undefined]);
    await vi.waitFor(() => {
      expect(saves.getLocalMatchSaveRepository().read()?.savedAt).toBe(20);
    });
    expect([...cloud.saved.keys()]).toEqual([CLOUD_PATH]);
  });
});
