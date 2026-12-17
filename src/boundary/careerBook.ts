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
export interface CareerBook {
  active: Career | null;
  history: CareerSave[];
  pending: CareerSave[];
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
    return raw ? cached.parse(JSON.parse(raw)) : undefined;
  } catch {
    return;
  }
}

function slots(uid: string | null) {
  const start = prefix(uid);
  const keys = Object.keys(browserStorage() ?? {}).filter(key => key.startsWith(start));
  return keys.flatMap(key => readSlot(key) ?? []).sort((a, b) => b.time - a.time);
}

export function openBook(uid: string | null): CareerBook {
  const active = loadCareer(uid);
  const entries = slots(uid);
  const history = recent(entries);
  if (active && history.length === 0) history.push({ ...snapshot(active), id: "0" });
  return { active, history, pending: entries.filter(s => s.pending) };
}

function rememberLegacy() {
  const prior = loadCareer(null);
  if (!prior || slots(null).length > 0) return;
  const entry = snapshot(prior);
  browserStorage()?.setItem(prefix(null) + entry.id, JSON.stringify({ ...entry, pending: false }));
}

function prune(uid: string | null) {
  const old = slots(uid).filter(s => !s.title && !s.pending).slice(20);
  for (const slot of old) browserStorage()?.removeItem(prefix(uid) + slot.id);
}

export function cacheSaves(uid: string | null, entries: CareerSave[], mode: "local" | "confirmed") {
  try {
    const storage = browserStorage();
    if (!storage) return false;
    if (uid === null && mode === "local") rememberLegacy();
    const pending = uid !== null && mode === "local";
    for (const entry of entries) {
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
