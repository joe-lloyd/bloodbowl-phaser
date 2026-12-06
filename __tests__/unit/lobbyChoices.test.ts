import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readLobby } from "../../src/boundary/firebaseLobby";
import { DEFAULT_SETTINGS } from "../../src/firebase/lobby";
import { currentLobby, vacateWhenGuestLeaves } from "../../src/ui/components/pages/lobbyChoices";

type Data = Record<string, unknown>;

const store = vi.hoisted(() => ({
  docs: new Map<string, Data>(),
  staleReads: new Map<string, Data>(),
  failTransactions: false,
}));

vi.mock("firebase/firestore", async (load) => {
  const snapshotOf = (data: Data | undefined) => ({
    exists: () => data !== undefined,
    data: () => data,
  });
  const write = (path: string, patch: Data) => {
    store.docs.set(path, { ...store.docs.get(path), ...patch });
  };
  return {
    ...(await load<object>()),
    doc: (_db: unknown, ...segments: string[]) => ({ path: segments.join("/") }),
    getDoc: (ref: { path: string }) =>
      Promise.resolve(snapshotOf(store.staleReads.get(ref.path) ?? store.docs.get(ref.path))),
    runTransaction: async (
      _db: unknown,
      work: (tx: {
        get: (ref: { path: string }) => Promise<ReturnType<typeof snapshotOf>>;
        update: (ref: { path: string }, patch: Data) => void;
        set: (ref: { path: string }, patch: Data) => void;
      }) => Promise<unknown>
    ) => {
      if (store.failTransactions) throw new Error("offline");
      return work({
        get: (ref) => Promise.resolve(snapshotOf(store.docs.get(ref.path))),
        update: (ref, patch) => {
          write(ref.path, patch);
        },
        set: (ref, patch) => {
          write(ref.path, patch);
        },
      });
    },
  };
});

const seatedLobby = (status: "lobby" | "active"): Data => ({
  code: "SEATED",
  hostUid: "host",
  guestUid: "me",
  status,
  players: {},
  settings: DEFAULT_SETTINGS,
  seedCommits: {},
  seedReveals: {},
  createdAt: null,
});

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
  store.docs.clear();
  store.staleReads.clear();
  store.failTransactions = false;
  store.docs.set("users/me", { activeMatchCode: "SEATED" });
  store.docs.set("games/SEATED", seatedLobby("lobby"));
});

describe("Host Game while seated as someone's guest", () => {
  it("gives up the seat and lets a new lobby open", async () => {
    expect(await currentLobby("me", undefined)).toBeNull();
    expect(store.docs.get("games/SEATED")).toMatchObject({ guestUid: null });
    expect(store.docs.get("users/me")).toMatchObject({ activeMatchCode: null });
  });

  it("goes to the match when the host started it between the read and the release", async () => {
    store.staleReads.set("games/SEATED", seatedLobby("lobby"));
    store.docs.set("games/SEATED", seatedLobby("active"));

    expect(await currentLobby("me", undefined)).toEqual({ code: "SEATED", playing: true });
  });

  it("tells Leave when the seat could not be given up, so it stays in the lobby", async () => {
    store.failTransactions = true;
    const seated = readLobby(seatedLobby("lobby"));

    await expect(vacateWhenGuestLeaves(seated, "me")).rejects.toThrow("offline");
    expect(store.docs.get("games/SEATED")).toMatchObject({ guestUid: "me", status: "lobby" });
  });
});
