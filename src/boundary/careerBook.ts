import { z } from "zod";
import { browserStorage } from "../game/persistence/browserStorage";
import { activeKey, encodeCareer, loadCareer, storedCareer, type Career } from "./career";

const save = z.object({
  id: z.string().regex(/^[0-9-]+$/),
  time: z.number().int().nonnegative(),
  title: z.string().max(48),
  run: storedCareer,
});
const cached = save.extend({ pending: z.boolean() });
export type CareerSave = z.infer<typeof save>;
export type SaveChange = CareerSave | { id: string; deleted: true; title?: never; run?: never };
export interface CareerBook {
  active: Career | null;
  history: CareerSave[];
  pending: SaveChange[];
}

export function readSave(raw: unknown) {
  return save.safeParse(raw).data;
}

function prefix(uid: string | null) {
  return uid ? "low-ward-account-" + encodeURIComponent(uid) + ":" : "low-ward-guest:";
}

function readSlot(key: string) {
  try {
    const raw = browserStorage()?.getItem(key);
    return raw?.startsWith("{") ? cached.parse(JSON.parse(raw)) : undefined;
  } catch {
    return;
  }
}

function slotKeys(uid: string | null) {
  const start = prefix(uid);
  return Object.keys(browserStorage() ?? {}).filter(key => key.startsWith(start));
}

function slots(keys: string[]) {
  return keys.flatMap(key => readSlot(key) ?? []).sort((a, b) => b.time - a.time);
}

export function openBook(uid: string | null): CareerBook {
  const active = loadCareer(uid);
  const keys = slotKeys(uid);
  const entries = slots(keys);
  const history = recent(entries);
  if (active && keys.length === 0) history.push({ ...snapshot(active), id: "0" });
  const pending: SaveChange[] = entries.filter(s => s.pending);
  for (const key of keys) {
    if (browserStorage()?.getItem(key) === "deleting") pending.push({ id: key.slice(prefix(uid).length), deleted: true });
  }
  return { active, history, pending };
}

function rememberLegacy() {
  const prior = loadCareer(null);
  if (!prior || slotKeys(null).length > 0) return;
  const entry = snapshot(prior);
  browserStorage()?.setItem(prefix(null) + entry.id, JSON.stringify({ ...entry, pending: false }));
}

function prune(uid: string | null) {
  const old = slots(slotKeys(uid)).filter(s => !s.title && !s.pending).slice(20);
  for (const slot of old) browserStorage()?.removeItem(prefix(uid) + slot.id);
}

export function removeSave(uid: string | null, id: string, confirmed = false) {
  try {
    const storage = browserStorage();
    if (!storage) return false;
    storage.setItem(prefix(uid) + id, uid && id !== "0" && !confirmed ? "deleting" : "deleted");
    return true;
  } catch {
    return false;
  }
}

export function removed(uid: string | null, id: string) {
  const value = browserStorage()?.getItem(prefix(uid) + id);
  return value === "deleted" || value === "deleting";
}

export function reconcileAccount(uid: string, before: CareerBook, entries: CareerSave[]) {
  const queued = new Set(before.pending.map(s => s.id));
  const current = new Set(entries.map(s => s.id));
  const visible = recent([...before.history, ...entries]);
  const stale = visible.filter(s => s.id !== "0" && !queued.has(s.id) && !current.has(s.id));
  for (const slot of stale) {
    if (!removed(uid, slot.id) && !removeSave(uid, slot.id, true)) return false;
  }
  return cacheSaves(uid, entries, "confirmed");
}

export function cacheSaves(uid: string | null, entries: CareerSave[], mode: "local" | "confirmed") {
  try {
    const storage = browserStorage();
    if (!storage) return false;
    if (uid === null && mode === "local") rememberLegacy();
    const pending = uid !== null && mode === "local";
    for (const entry of entries) {
      if (removed(uid, entry.id)) continue;
      storage.setItem(prefix(uid) + entry.id, JSON.stringify({ ...entry, run: encodeCareer(entry.run), pending }));
    }
    const current = entries[0];
    if (mode === "local" && current) storage.setItem(activeKey(uid), JSON.stringify(encodeCareer(current.run)));
    prune(uid);
    return true;
  } catch {
    return false;
  }
}

export function recent(entries: CareerSave[]) {
  const unique = [...new Map(entries.map(s => [s.id, s])).values()];
  unique.sort((a, b) => b.time - a.time);
  let auto = 0;
  return unique.filter(s => Boolean(s.title) || ++auto <= 20);
}

export function snapshot(run: Career, title = ""): CareerSave {
  const time = Date.now();
  const id = [time, ...crypto.getRandomValues(new Uint32Array(2))].join("-");
  return { id, time, title, run };
}

export function fallen(run: Career) {
  const last = run.results.at(-1);
  return last !== undefined && !last.standIns?.includes(1) && last.dead.some(d => d.number === 1);
}
