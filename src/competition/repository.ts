import { readGameType } from "../game/variants/gameTypes";
import {
  readCompetition,
  readCompetitions,
  unreadableCompetitions,
  readCompetitionStore,
} from "../boundary/competitionRepository";
import { firebaseDocument } from "../boundary/firebaseJson";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  where,
} from "firebase/firestore";
import { getDb } from "../firebase/config";
import { isFirebaseConfigured } from "../firebase/configured";
import {
  collectionName,
  deviceCopies,
  deviceCopy,
  deviceKey,
  forgetDeviceCopy,
  holdOnDevice,
  isNetworkFailure,
  keptOnDevice,
  refreshFromAccount,
  rememberAccountCopy,
  rememberAccountList,
  signedInUid,
  uploadSoon,
  waitsForUpload,
  withinReadWait,
} from "./deviceCopies";
import { readSevensRuleset } from "../game/rules/sevensRuleset";
import { type CompetitionDoc, type CompetitionType } from "./types";
import { repairBracketLinkage, withResultsFromFixtures } from "./logic";

const LOCAL_STORAGE_KEY = "bloodbowl_competitions";

type LocalStore = Record<string, CompetitionDoc>;

const storageKey = deviceKey;
const NOT_FOUND = "Competition not found.";
const OFFLINE_DELETE =
  "Deleting a competition needs a connection. Try again once you are online.";

function readLocal(): LocalStore {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    return raw ? readCompetitionStore(raw) : {};
  } catch {
    return {};
  }
}

function writeLocal(store: LocalStore): void {
  localStorage.setItem(
    LOCAL_STORAGE_KEY,
    JSON.stringify({ ...unreadableLocal(), ...store })
  );
}

function unreadableLocal(): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    return raw ? unreadableCompetitions(raw) : {};
  } catch {
    return {};
  }
}

function assertRulesetKept(
  before: CompetitionDoc["ruleset"],
  after: CompetitionDoc
): void {
  if (readSevensRuleset(before) !== readSevensRuleset(after.ruleset)) {
    throw new Error(
      "The Sevens rules cannot change during a tournament or league season."
    );
  }
}

function assertGameTypeKept(
  before: CompetitionDoc["gameType"],
  after: CompetitionDoc
): void {
  if (readGameType(before) !== readGameType(after.gameType)) {
    throw new Error(
      "The game type cannot change during a tournament or league season."
    );
  }
}

export async function saveCompetition(
  competition: CompetitionDoc
): Promise<void> {
  if (competition.organizerUid && isFirebaseConfigured()) {
    const uid = keptOnDevice(competition);
    if (uid) {
      holdOnDevice(uid, competition);
      await uploadSoon(uid);
      return;
    }
    await setDoc(
      doc(getDb(), collectionName(competition.type), competition.id),
      firebaseDocument(competition)
    );
    return;
  }
  const store = readLocal();
  const before = store[storageKey(competition.type, competition.id)];
  if (before) assertRulesetKept(before.ruleset, competition);
  if (before) assertGameTypeKept(before.gameType, competition);
  store[storageKey(competition.type, competition.id)] =
    structuredClone(competition);
  writeLocal(store);
}

export async function deleteCompetitionDoc(
  competition: CompetitionDoc
): Promise<void> {
  if (competition.organizerUid && isFirebaseConfigured()) {
    const uid = keptOnDevice(competition);
    if (uid && !navigator.onLine) throw new Error(OFFLINE_DELETE);
    await deleteDoc(
      doc(getDb(), collectionName(competition.type), competition.id)
    );
    if (uid) forgetDeviceCopy(uid, storageKey(competition.type, competition.id));
  }
  removeLocalCompetitions([competition.id]);
}

export function readLocalCompetitions(): CompetitionDoc[] {
  return Object.values(readLocal());
}

export function removeLocalCompetitions(ids: string[]): void {
  if (ids.length === 0) return;
  const store = readLocal();
  const remove = new Set(ids);
  const next: LocalStore = {};
  for (const [key, competition] of Object.entries(store)) {
    if (!remove.has(competition.id)) next[key] = competition;
  }
  writeLocal(next);
}

function normalizeOnRead(
  competition: CompetitionDoc | null
): CompetitionDoc | null {
  return competition ? normalizeCompetition(competition) : null;
}

async function readFromAccount(
  type: CompetitionType,
  id: string,
  held: CompetitionDoc | null
): Promise<CompetitionDoc | null> {
  const read = getDoc(doc(getDb(), collectionName(type), id));
  const snapshot = await (held ? withinReadWait(read) : read);
  const uid = signedInUid();
  if (!snapshot.exists()) {
    if (uid) forgetDeviceCopy(uid, storageKey(type, id));
    return null;
  }
  if (uid) rememberAccountCopy(uid, snapshot.data());
  return readCompetition(snapshot.data());
}

async function accountCompetition(
  type: CompetitionType,
  id: string
): Promise<CompetitionDoc | null> {
  const uid = signedInUid();
  const key = storageKey(type, id);
  const held = uid ? deviceCopy(uid, key) : null;
  if (uid && held && waitsForUpload(uid, key)) {
    void uploadSoon(uid);
    return held;
  }
  return readFromAccount(type, id, held).catch(() => held ?? readLocal()[key] ?? null);
}

export async function getCompetition(
  type: CompetitionType,
  id: string
): Promise<CompetitionDoc | null> {
  if (isFirebaseConfigured()) {
    const found = await accountCompetition(type, id);
    if (found) return normalizeOnRead(found);
  }
  return normalizeOnRead(readLocal()[storageKey(type, id)] ?? null);
}

function localOnly(type: CompetitionType, id: string): boolean {
  const local = readLocal()[storageKey(type, id)];
  return !!local && !local.organizerUid;
}

type CompetitionChange = (latest: CompetitionDoc) => CompetitionDoc | null;

function checkedChange(latest: CompetitionDoc, change: CompetitionChange): CompetitionDoc | null {
  const { ruleset, gameType } = latest;
  const next = change(latest);
  if (!next) return null;
  assertRulesetKept(ruleset, next);
  assertGameTypeKept(gameType, next);
  return next;
}

async function changeOnDevice(
  uid: string,
  key: string,
  change: CompetitionChange
): Promise<CompetitionDoc> {
  await refreshFromAccount(uid, key);
  const latest = normalizeOnRead(deviceCopy(uid, key));
  if (!latest) throw new Error(NOT_FOUND);
  const next = checkedChange(latest, change);
  if (!next) return latest;
  holdOnDevice(uid, next);
  await uploadSoon(uid);
  return next;
}

async function changeInAccount(
  type: CompetitionType,
  id: string,
  change: CompetitionChange
): Promise<CompetitionDoc | null> {
  const ref = doc(getDb(), collectionName(type), id);
  let foundRemote = false;
  let stored: unknown = null;
  const remote = await runTransaction(getDb(), async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists()) return null;
    foundRemote = true;
    stored = snapshot.data();
    const latest = normalizeCompetition(readCompetition(stored));
    const next = checkedChange(latest, change);
    if (!next) return latest;
    stored = firebaseDocument(next);
    tx.set(ref, stored);
    return next;
  }).catch((reason: unknown) => {
    if (!foundRemote && localOnly(type, id)) return null;
    throw reason;
  });
  const uid = signedInUid();
  if (remote && uid) rememberAccountCopy(uid, stored);
  return remote;
}

export async function updateCompetition(
  type: CompetitionType,
  id: string,
  change: CompetitionChange
): Promise<CompetitionDoc> {
  if (isFirebaseConfigured()) {
    const uid = signedInUid();
    const key = storageKey(type, id);
    if (uid && deviceCopy(uid, key)) return changeOnDevice(uid, key, change);
    const remote = await changeInAccount(type, id, change);
    if (remote) return remote;

    if (!localOnly(type, id)) throw new Error(NOT_FOUND);
  }
  const latest = normalizeOnRead(readLocal()[storageKey(type, id)] ?? null);
  if (!latest) throw new Error(NOT_FOUND);
  const next = checkedChange(latest, change);
  if (!next) return latest;
  const store = readLocal();
  store[storageKey(type, id)] = structuredClone(next);
  writeLocal(store);
  return next;
}

export async function findCompetitionById(
  id: string
): Promise<CompetitionDoc | null> {
  return (
    (await getCompetition("league", id)) ?? getCompetition("tournament", id)
  );
}

export async function listCompetitions(
  type: CompetitionType,
  uid: string | null
): Promise<CompetitionDoc[]> {
  const local = Object.values(readLocal()).filter(
    (competition) => competition.type === type
  );
  const remote =
    uid && isFirebaseConfigured() ? await accountCompetitions(type, uid) : [];
  const combined = new Map<string, CompetitionDoc>();
  for (const competition of [...local, ...remote]) combined.set(storageKey(competition.type, competition.id), competition)
  ;
  return [...combined.values()]
    .map((element) => normalizeCompetition(element))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

async function readAccountLists(type: CompetitionType, uid: string) {
  const competitions = collection(getDb(), collectionName(type));
  const organizedQuery = query(competitions, where("organizerUid", "==", uid));
  const joinedQuery = query(competitions, where("participantUids", "array-contains", uid));
  const [organized, joined] = await Promise.all([
    getDocsFromServer(organizedQuery),
    getDocsFromServer(joinedQuery),
  ]);
  return {
    organized: organized.docs.map((item) => item.data()),
    joined: joined.docs.map((item) => item.data()),
  };
}

async function accountCompetitions(
  type: CompetitionType,
  uid: string
): Promise<CompetitionDoc[]> {
  const held = deviceCopies(uid, type);
  try {
    const read = readAccountLists(type, uid);
    const { organized, joined } = await (held.length > 0 ? withinReadWait(read) : read);
    rememberAccountList(uid, type, organized);
    const waiting = deviceCopies(uid, type).filter((competition) =>
      waitsForUpload(uid, storageKey(competition.type, competition.id))
    );
    return [...readCompetitions([...organized, ...joined]), ...waiting];
  } catch (error) {
    if (held.length === 0 && !isNetworkFailure(error)) throw error;
    console.warn("[competition] showing the competitions kept on this device", error);
    return held;
  }
}

function normalizeCompetition(competition: CompetitionDoc): CompetitionDoc {
  if (
    competition.type === "tournament" &&
    competition.format === "single-elimination"
  )
    repairBracketLinkage(competition.fixtures);
  if (competition.ruleset !== undefined) readSevensRuleset(competition.ruleset);
  if (competition.gameType !== undefined) readGameType(competition.gameType);
  return withResultsFromFixtures(competition);
}

export async function listOpenCompetitions(
  type: CompetitionType
): Promise<CompetitionDoc[]> {
  if (!isFirebaseConfigured()) return [];
  const competitions = collection(getDb(), collectionName(type));
  const snapshot = await getDocs(
    query(
      competitions,
      where("status", "==", "draft"),
      where("online.listed", "==", true),
      limit(50)
    )
  );
  return readCompetitions(snapshot.docs.map((item) => item.data()))
    .map((element) => normalizeCompetition(element))
    .filter((competition) => competition.entrants.length < (competition.online?.places ?? 0))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function subscribeCompetition({
  type,
  id,
  onChange,
}: {
  type: CompetitionType;
  id: string;
  onChange: (competition: CompetitionDoc | null) => void;
}): () => void {
  const key = storageKey(type, id);
  return onSnapshot(
    doc(getDb(), collectionName(type), id),
    (snapshot) => {
      if (!snapshot.exists()) {
        onChange(null);
        return;
      }
      const uid = signedInUid();
      const held = uid && waitsForUpload(uid, key) ? deviceCopy(uid, key) : null;
      if (held) {
        onChange(normalizeCompetition(held));
        return;
      }
      if (uid && !snapshot.metadata.fromCache) rememberAccountCopy(uid, snapshot.data());
      const competition = readCompetition(snapshot.data());
      onChange(normalizeCompetition(competition));
    },
    (error) => {
      console.warn("[competition] could not follow the competition", error);
    }
  );
}
