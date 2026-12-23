import { Timestamp } from "firebase/firestore";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { type Envelope, PROTOCOL_VERSION } from "../../../src/network/envelope";

type Listener = (snapshot: {
  docChanges(): { type: string; doc: { data(): Envelope } }[];
}) => void;

const firestore = vi.hoisted(() => {
  const state: {
    listener: Listener | null;
    sharedListener: Listener | null;
    listened: unknown[];
    newestAt: Timestamp | null;
    written: Record<string, unknown>[];
    newestLookup: Promise<void>;
  } = {
  listener: null,
  sharedListener: null,

  listened: new Array<unknown>(),
  newestAt: null,
  written: new Array<Record<string, unknown>>(),
  newestLookup: Promise.resolve(),
};
  return state;
});

vi.mock("firebase/firestore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("firebase/firestore")>();
  return {
  ...actual,
  collection: (_db: unknown, ...path: string[]) => path.join("/"),
  query: (...parts: unknown[]) => parts,
  orderBy: (field: string, dir: string) => ["orderBy", field, dir],
  where: (field: string, op: string, value: unknown) => [
    "where",
    field,
    op,
    value,
  ],
  limit: (n: number) => ["limit", n],
  serverTimestamp: () => "server-time",
  getDocs: async () => {
    await firestore.newestLookup;
    return {
      docs:
        firestore.newestAt === null ? [] : [{ get: () => firestore.newestAt }],
    };
  },
  onSnapshot: (listened: unknown[], listener: Listener) => {
    if (listened[0] === "games/CODE/messages") {
      firestore.sharedListener = listener;
      return vi.fn<() => void>();
    }
    firestore.listened = listened;
    firestore.listener = listener;
    return () => {};
  },
  addDoc: async (collection: string, data: Record<string, unknown>) => {
    firestore.written.push({ ...data, collection });
  },
};
});

const { FirestoreTransport } =
  await import("../../../src/network/FirestoreTransport");

const envelope = (seq: number, from = "host-uid"): Envelope => ({
  kind: "chat",
  payload: { text: `#${String(seq)}`, senderName: "Host" },
  seq,
  from,
  ts: seq,
});

const hello = (protocolVersion: number, seq: number): Envelope => ({
  kind: "hello",
  payload: { protocolVersion, applied: 0, checksum: "" },
  seq,
  from: "host-uid",
  ts: seq,
});

function arrive(envelopes: Envelope[], listener = firestore.listener) {
  fixtureValue(listener)({
    docChanges: () =>
      envelopes.map((data) => ({ type: "added", doc: { data: () => data } })),
  });
}

const ROUTE = { code: "CODE", selfId: "guest-uid", peerId: "host-uid" };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const noop = () => {};

beforeEach(() => {
  vi.stubEnv("VITE_FIREBASE_API_KEY", "test-api-key");
  vi.stubEnv("VITE_FIREBASE_AUTH_DOMAIN", "bloodbowl-test.firebaseapp.com");
  vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "bloodbowl-test");
  vi.stubEnv("VITE_FIREBASE_APP_ID", "1:1:web:1");
  firestore.listener = null;
  firestore.sharedListener = null;
  firestore.listened = [];
  firestore.newestAt = null;
  firestore.written = [];
  firestore.newestLookup = Promise.resolve();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("FirestoreTransport", () => {
  it("listens only for messages after the newest one in the log", async () => {
    const newestAt = Timestamp.fromMillis(1234);
    firestore.newestAt = newestAt;
    const transport = new FirestoreTransport(ROUTE);
    await flush();

    expect(firestore.listened).toContainEqual(["where", "at", ">", newestAt]);
    const received: number[] = [];
    transport.subscribe((incoming) => {
      received.push(incoming.seq);
    });
    arrive([envelope(4), envelope(5, "guest-uid")]);
    expect(received).toEqual([4]);
  });

  it("an empty log listens from the start", async () => {
    const transport = new FirestoreTransport(ROUTE);
    await flush();

    expect(firestore.listened).toEqual([
      "games/CODE/outbox/host-uid/messages",
      ["orderBy", "at", "asc"],
    ]);
    const received: number[] = [];
    transport.subscribe((incoming) => {
      received.push(incoming.seq);
    });
    arrive([envelope(1)]);
    expect(received).toEqual([1]);
  });

  it("also says hello where an older app listens, so its coach is told to update", async () => {
    const transport = new FirestoreTransport(ROUTE);
    await transport.send({ kind: "hello", payload: { protocolVersion: 50, applied: 0, checksum: "" }, seq: 1, from: "guest-uid", ts: 1 });
    await transport.send(envelope(2, "guest-uid"));

    expect(firestore.written.map(({ collection, seq }) => [collection, seq])).toEqual([
      ["games/CODE/outbox/guest-uid/messages", 1],
      ["games/CODE/messages", 1],
      ["games/CODE/outbox/guest-uid/messages", 2],
    ]);
  });

  it("hears an older app say hello, and nothing else it sends", async () => {
    const transport = new FirestoreTransport(ROUTE);
    await flush();
    const received: number[] = [];
    transport.subscribe((incoming) => {
      received.push(incoming.seq);
    });
    arrive([hello(49, 1), envelope(2), hello(PROTOCOL_VERSION, 3)], firestore.sharedListener);

    expect(received).toEqual([1]);
  });

  it("holds sends until the listener is attached, and stamps them with the server's time", async () => {
    let lookedUp = noop;
    firestore.newestLookup = new Promise((resolve) => (lookedUp = resolve));
    const transport = new FirestoreTransport(ROUTE);
    const sent = transport.send(envelope(1, "guest-uid"));
    await flush();
    expect(firestore.written).toEqual([]);

    lookedUp();
    await sent;
    expect(firestore.written).toEqual([
      expect.objectContaining({ seq: 1, at: "server-time", collection: "games/CODE/outbox/guest-uid/messages" }),
    ]);
    expect(firestore.listener).not.toBeNull();
  });
});
