import { z } from "zod";
import { browserStorage } from "../game/persistence/browserStorage";
import { careerSchema, loadCareer, type Career } from "./career";

const save = z.object({
  id: z.string().regex(/^[0-9-]+$/),
  time: z.number().int().nonnegative(),
  title: z.string().max(48),
  run: careerSchema,
});
const book = z.object({
  active: careerSchema.nullable(),
  history: z.array(save),
  pending: z.array(save),
});
export type CareerBook = z.infer<typeof book>;
export type CareerSave = z.infer<typeof save>;

export function readSave(raw: unknown) {
  return save.safeParse(raw).data;
}

function bookKey(uid: string | null) {
  return uid ? "low-ward-account-" + uid : "low-ward-guest";
}

export function openBook(uid: string | null): CareerBook {
  const empty = { active: null, history: [], pending: [] };
  try {
    const raw = browserStorage()?.getItem(bookKey(uid));
    if (raw) return book.parse(JSON.parse(raw));
    const active = uid ? null : loadCareer();
    return { ...empty, active, history: active ? [snapshot(active)] : [] };
  } catch {
    return empty;
  }
}

export function storeBook(uid: string | null, value: CareerBook) {
  try {
    const storage = browserStorage();
    if (!storage) return false;
    storage.setItem(bookKey(uid), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function recent(entries: CareerSave[]) {
  const unique = [...new Map(entries.map(s => [s.id, s])).values()];
  unique.sort((a, b) => b.time - a.time);
  let manual = 0;
  let auto = 0;
  return unique.filter(s => (s.title ? ++manual : ++auto) <= 20);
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
