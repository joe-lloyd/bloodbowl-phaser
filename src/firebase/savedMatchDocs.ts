import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { readGoneMatches, type GoneMatches } from "../boundary/goneMatches";
import { isPacked, pack, unpack } from "../boundary/packed";
import { isSameMatch } from "../game/persistence/newestSave";
import { deserializeMatchSave, type MatchSave } from "../headless/serialization";
import { getDb } from "./config";

const CURRENT = "match";
const OLDER_APPS = "local";
const OTHER = "other";
const PLACES = [CURRENT, OLDER_APPS, OTHER] as const;
const GONE = "gone";
const GONE_KEPT = 50;

type Place = (typeof PLACES)[number];

export interface AccountMatches {
  readonly current: MatchSave | null;
  readonly other: MatchSave | null;
  readonly gone: GoneMatches;
}

function savedMatchDoc(uid: string, id: Place | typeof GONE) {
  return doc(getDb(), "users", uid, "saved-matches", id);
}

function readCopy(stored: unknown): MatchSave | null {
  try {
    return deserializeMatchSave(isPacked(stored) ? unpack(stored) : stored);
  } catch (error) {
    console.warn("Ignoring unreadable cloud match save:", error);
    return null;
  }
}

async function readPlace(uid: string, place: Place): Promise<MatchSave | null> {
  const stored = await getDoc(savedMatchDoc(uid, place));
  return stored.exists() ? readCopy(stored.data()) : null;
}

async function readGone(uid: string): Promise<GoneMatches> {
  const stored = await getDoc(savedMatchDoc(uid, GONE));
  return stored.exists() ? readGoneMatches(stored.data()) : {};
}

export async function readAccountMatches(uid: string): Promise<AccountMatches> {
  const [current, older, other, gone] = await Promise.all([
    readPlace(uid, CURRENT),
    readPlace(uid, OLDER_APPS),
    readPlace(uid, OTHER),
    readGone(uid),
  ]);
  const newest = older && (!current || older.savedAt > current.savedAt) ? older : current;
  return { current: newest, other, gone };
}

async function store(uid: string, place: Place, save: MatchSave): Promise<void> {
  await setDoc(savedMatchDoc(uid, place), { savedAt: save.savedAt, ...pack(save) });
}

export const storeCurrentMatch = (uid: string, save: MatchSave): Promise<void> => store(uid, CURRENT, save);

export const storeOtherMatch = (uid: string, save: MatchSave | null): Promise<void> =>
  save ? store(uid, OTHER, save) : deleteDoc(savedMatchDoc(uid, OTHER));

function goneWith(gone: GoneMatches, seed: number): GoneMatches {
  const all: Record<string, number> = { ...gone, [seed]: Date.now() };
  const newestFirst = Object.entries(all).sort(([, a], [, b]) => b - a);
  return Object.fromEntries(newestFirst.slice(0, GONE_KEPT));
}

export function unlessGone(gone: GoneMatches, save: MatchSave | null): MatchSave | null {
  if (!save) return null;
  return save.savedAt > (gone[save.rng.initialSeed] ?? -Infinity) ? save : null;
}

export async function forgetMatch(uid: string, save: MatchSave): Promise<void> {
  await setDoc(savedMatchDoc(uid, GONE), { matches: goneWith(await readGone(uid), save.rng.initialSeed) });
  await Promise.all(
    PLACES.map(async (place) => {
      const held = await readPlace(uid, place);
      if (held && isSameMatch(held, save)) await deleteDoc(savedMatchDoc(uid, place));
    })
  );
}
