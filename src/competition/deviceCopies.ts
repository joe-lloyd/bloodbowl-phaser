import { FirebaseError } from "firebase/app";
import {
  collection,
  doc,
  getDoc,
  getDocsFromServer,
  query,
  runTransaction,
  where,
} from "firebase/firestore";
import {
  type CompetitionMirror,
  readCompetitionMirror,
  writeCompetitionMirror,
} from "../boundary/competitionMirror";
import { readCompetition } from "../boundary/competitionRepository";
import { firebaseDocument } from "../boundary/firebaseJson";
import { canonical, fnv1a } from "../headless/checksum";
import { getCurrentUser, subscribeToAuth } from "../firebase/auth";
import { getDb } from "../firebase/config";
import type { CompetitionDoc, CompetitionType } from "./types";

const SAVE_WAIT_MS = 4000;
const READ_WAIT_MS = 5000;
const PULL_EVERY_MS = 60 * 60 * 1000;
const NETWORK_CODES = new Set(["unavailable", "deadline-exceeded"]);
const TYPES: readonly CompetitionType[] = ["league", "tournament"];

type Push = "written" | "conflict";

const listeners = new Set<() => void>();
const uploads: { queue: Promise<unknown> } = { queue: Promise.resolve() };
const seen: { uid: string | null; conflicts: string } = { uid: null, conflicts: "" };

export function collectionName(type: CompetitionType): "leagues" | "tournaments" {
  return type === "league" ? "leagues" : "tournaments";
}

export function deviceKey(type: CompetitionType, id: string): string {
  return `${type}:${id}`;
}

function keyOf(competition: CompetitionDoc): string {
  return deviceKey(competition.type, competition.id);
}

function competitionText(raw: unknown): string {
  const text = canonical(firebaseDocument(readCompetition(raw)));
  return `${fnv1a(text)}-${text.length.toString(36)}`;
}

export function signedInUid(): string | null {
  return getCurrentUser()?.uid ?? null;
}

export function keptOnDevice(competition: CompetitionDoc): string | null {
  const uid = signedInUid();
  const own = uid !== null && competition.organizerUid === uid;
  return own && competition.online === undefined ? uid : null;
}

function change(uid: string, edit: (mirror: CompetitionMirror) => CompetitionMirror): void {
  const next = edit(readCompetitionMirror(uid));
  writeCompetitionMirror(uid, next);
  if (uid === seen.uid) seen.conflicts = next.conflicts.join("|");
  for (const listener of listeners) listener();
}

function without(list: readonly string[], key: string): string[] {
  return list.filter((item) => item !== key);
}

function withKey(list: readonly string[], key: string): string[] {
  return list.includes(key) ? [...list] : [...list, key];
}

function storedCopy(mirror: CompetitionMirror, key: string): CompetitionDoc | null {
  const raw = mirror.docs[key];
  if (raw === undefined) return null;
  try {
    return readCompetition(raw);
  } catch (error) {
    console.warn("[competition] skipped an unreadable device copy", error);
    return null;
  }
}

export function deviceCopy(uid: string, key: string): CompetitionDoc | null {
  return storedCopy(readCompetitionMirror(uid), key);
}

export function waitsForUpload(uid: string, key: string): boolean {
  return readCompetitionMirror(uid).pending.includes(key);
}

export function deviceCopies(uid: string, type: CompetitionType): CompetitionDoc[] {
  const mirror = readCompetitionMirror(uid);
  return Object.keys(mirror.docs)
    .flatMap((key) => storedCopy(mirror, key) ?? [])
    .filter((competition) => competition.type === type);
}

export function rememberAccountCopy(uid: string, raw: unknown): void {
  const competition = readCompetition(raw);
  if (competition.organizerUid !== uid || competition.online !== undefined) return;
  const key = keyOf(competition);
  change(uid, (mirror) => {
    if (mirror.pending.includes(key)) return mirror;
    return {
      ...mirror,
      docs: { ...mirror.docs, [key]: firebaseDocument(competition) },
      synced: { ...mirror.synced, [key]: competitionText(raw) },
    };
  });
}

export function forgetDeviceCopy(uid: string, key: string): void {
  const kept = readCompetitionMirror(uid);
  if (!(key in kept.docs) && !kept.pending.includes(key)) return;
  change(uid, (mirror) => {
    const docs = { ...mirror.docs };
    const synced = { ...mirror.synced };
    Reflect.deleteProperty(docs, key);
    Reflect.deleteProperty(synced, key);
    return { ...mirror, docs, synced, pending: without(mirror.pending, key), conflicts: without(mirror.conflicts, key) };
  });
}

function forgetGoneCopies(uid: string, type: CompetitionType, present: ReadonlySet<string>): void {
  const mirror = readCompetitionMirror(uid);
  for (const competition of deviceCopies(uid, type)) {
    const key = keyOf(competition);
    if (!present.has(key) && !mirror.pending.includes(key)) forgetDeviceCopy(uid, key);
  }
}

export function rememberAccountList(
  uid: string,
  type: CompetitionType,
  raws: readonly unknown[]
): void {
  const present = new Set<string>();
  for (const raw of raws) {
    try {
      rememberAccountCopy(uid, raw);
      present.add(keyOf(readCompetition(raw)));
    } catch (error) {
      console.warn("[competition] skipped an unreadable account copy", error);
    }
  }
  forgetGoneCopies(uid, type, present);
}

export function holdOnDevice(uid: string, competition: CompetitionDoc): void {
  const key = keyOf(competition);
  change(uid, (mirror) => ({
    ...mirror,
    docs: { ...mirror.docs, [key]: firebaseDocument(competition) },
    pending: withKey(mirror.pending, key),
  }));
}

export function isNetworkFailure(cause: unknown): boolean {
  return cause instanceof FirebaseError && NETWORK_CODES.has(cause.code);
}

function accountRef(key: string) {
  const at = key.indexOf(":");
  const type = key.slice(0, at) === "league" ? "league" : "tournament";
  return doc(getDb(), collectionName(type), key.slice(at + 1));
}

function push(key: string, local: unknown, base: string | undefined): Promise<Push> {
  const reference = accountRef(key);
  return runTransaction(getDb(), async (transaction): Promise<Push> => {
    const snapshot = await transaction.get(reference);
    const stored = snapshot.exists() ? competitionText(snapshot.data()) : undefined;
    if (base !== undefined && stored !== base) return "conflict";
    transaction.set(reference, firebaseDocument(local));
    return "written";
  });
}

interface Sent {
  readonly key: string;
  readonly sent: unknown;
  readonly outcome: Push;
}

function settle(uid: string, { key, sent, outcome }: Sent): void {
  change(uid, (mirror) => {
    if (outcome === "conflict") return { ...mirror, conflicts: withKey(mirror.conflicts, key) };
    const text = competitionText(sent);
    const current = mirror.docs[key];
    const unchanged = current !== undefined && competitionText(current) === text;
    return {
      ...mirror,
      synced: { ...mirror.synced, [key]: text },
      pending: unchanged ? without(mirror.pending, key) : mirror.pending,
    };
  });
}

async function uploadOne(uid: string, key: string): Promise<boolean> {
  const mirror = readCompetitionMirror(uid);
  const local = mirror.docs[key];
  if (local === undefined) {
    change(uid, (latest) => ({ ...latest, pending: without(latest.pending, key) }));
    return true;
  }
  try {
    const outcome = await push(key, local, mirror.synced[key]);
    settle(uid, { key, sent: local, outcome });
    return true;
  } catch (cause) {
    if (!isNetworkFailure(cause)) console.error("[competition] could not upload a device copy", cause);
    return false;
  }
}

async function uploadAll(uid: string): Promise<void> {
  for (let round = 0; round < 3; round += 1) {
    const mirror = readCompetitionMirror(uid);
    const keys = mirror.pending.filter((key) => !mirror.conflicts.includes(key));
    if (keys.length === 0) return;
    for (const key of keys) {
      if (!(await uploadOne(uid, key))) return;
    }
  }
}

export function uploadDeviceCopies(uid: string): Promise<void> {
  const run = uploads.queue.then(() => uploadAll(uid));
  uploads.queue = run.catch(() => undefined);
  return run;
}

export function uploadSoon(uid: string): Promise<void> {
  if (!navigator.onLine) return Promise.resolve();
  const upload = uploadDeviceCopies(uid).catch((error: unknown) => {
    console.error("[competition] could not upload device copies", error);
  });
  return Promise.race([upload, new Promise<void>((resolve) => setTimeout(resolve, SAVE_WAIT_MS))]);
}

export function withinReadWait<Value>(read: Promise<Value>): Promise<Value> {
  return Promise.race([
    read,
    new Promise<Value>((_resolve, reject) =>
      setTimeout(() => {
        reject(new Error("The account did not answer in time."));
      }, READ_WAIT_MS)
    ),
  ]);
}

export async function refreshFromAccount(uid: string, key: string): Promise<void> {
  if (!navigator.onLine || waitsForUpload(uid, key)) return;
  try {
    const snapshot = await withinReadWait(getDoc(accountRef(key)));
    if (snapshot.exists()) rememberAccountCopy(uid, snapshot.data());
    else forgetDeviceCopy(uid, key);
  } catch {
    return;
  }
}

async function pullOrganized(uid: string): Promise<void> {
  if (!navigator.onLine) return;
  const pulledAt = readCompetitionMirror(uid).pulledAt;
  if (pulledAt !== null && Date.now() - pulledAt < PULL_EVERY_MS) return;
  for (const type of TYPES) {
    const organized = query(collection(getDb(), collectionName(type)), where("organizerUid", "==", uid));
    const snapshot = await getDocsFromServer(organized);
    rememberAccountList(uid, type, snapshot.docs.map((item) => item.data()));
  }
  change(uid, (mirror) => ({ ...mirror, pulledAt: Date.now() }));
}

function syncAccount(uid: string): void {
  void uploadDeviceCopies(uid)
    .then(() => pullOrganized(uid))
    .catch((error: unknown) => {
      if (!isNetworkFailure(error)) console.warn("[competition] could not sync competitions", error);
    });
}

export function connectCompetitionsToAuth(): void {
  let uid: string | null = null;
  subscribeToAuth((user) => {
    uid = user?.uid ?? null;
    if (uid) syncAccount(uid);
  });
  addEventListener("online", () => {
    if (uid) syncAccount(uid);
  });
}

export function subscribeDeviceCopies(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function conflictedKeys(): string {
  const uid = signedInUid();
  if (uid !== seen.uid) {
    seen.uid = uid;
    seen.conflicts = uid ? readCompetitionMirror(uid).conflicts.join("|") : "";
  }
  return seen.conflicts;
}

export function conflictName(key: string): string {
  const uid = signedInUid();
  const name = uid ? deviceCopy(uid, key)?.name : undefined;
  return name ?? "A competition";
}

export async function keepDeviceCopy(key: string): Promise<CompetitionDoc | null> {
  const uid = signedInUid();
  if (!uid) return null;
  const snapshot = await getDoc(accountRef(key));
  const base = snapshot.exists() ? competitionText(snapshot.data()) : undefined;
  change(uid, (mirror) => {
    const synced = { ...mirror.synced };
    if (base === undefined) Reflect.deleteProperty(synced, key);
    else synced[key] = base;
    return { ...mirror, synced, conflicts: without(mirror.conflicts, key) };
  });
  await uploadDeviceCopies(uid);
  return deviceCopy(uid, key);
}

export async function takeAccountCopy(key: string): Promise<CompetitionDoc | null> {
  const uid = signedInUid();
  if (!uid) return null;
  const snapshot = await getDoc(accountRef(key));
  forgetDeviceCopy(uid, key);
  if (!snapshot.exists()) return null;
  rememberAccountCopy(uid, snapshot.data());
  return deviceCopy(uid, key);
}
