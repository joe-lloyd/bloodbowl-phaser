import { beforeEach, expect, it } from "vitest";
import { cacheSaves, openBook, readSave, reconcileAccount, removeSave, snapshot } from "../../src/boundary/careerBook";
import { careerSchema, encodeCareer, type Career } from "../../src/boundary/career";
import { RosterName } from "../../src/types/Team";

const run: Career = {
  name: "Renn", club: "Rags", origin: "Human", crew: RosterName.HUMAN, talent: "Dodge", results: [],
};

beforeEach(() => { localStorage.clear(); });

it("keeps the calendar in active, pending and account saves while legacy readers skip them", () => {
  const slot = snapshot({ ...run, week: { days: ["Training"], honest: true } });
  cacheSaves("coach", [slot], "local");
  const book = openBook("coach");
  expect(book.active).toEqual(slot.run);
  expect(book.pending[0]?.run).toEqual(slot.run);
  const payload = encodeCareer(slot.run);
  const legacy = careerSchema.omit({ week: true });
  expect(legacy.safeParse(payload).success).toBe(false);
  expect(legacy.parse(encodeCareer(run))).toEqual(run);
  expect(readSave({ ...slot, run: payload })).toEqual(slot);
});

it("keeps a second tab’s named save queued when the first upload finishes", () => {
  const first = snapshot(run);
  const other = snapshot({ ...run, name: "Nettie" }, "Before the trial");
  cacheSaves("coach", [first], "local");
  cacheSaves("coach", [other], "local");
  cacheSaves("coach", [first], "confirmed");
  const book = openBook("coach");
  expect(book.pending.map(s => s.title)).toEqual(["Before the trial"]);
  expect(book.active?.name).toBe("Nettie");
  expect(openBook("another").history).toEqual([]);
});

it("retains the first named guest save when both lists grow beyond twenty", () => {
  for (let i = 1; i <= 21; i++) {
    cacheSaves(null, [snapshot(run, "Save " + String(i)), snapshot(run)], "local");
  }
  const { history } = openBook(null);
  expect(history.filter(s => s.title === "")).toHaveLength(20);
  expect(history.filter(s => s.title !== "")).toHaveLength(21);
  expect(history.find(s => s.title === "Save 1")?.run.name).toBe("Renn");
});

it("deletes the last guest checkpoint without recreating it from the active run", () => {
  const slot = snapshot(run);
  cacheSaves(null, [slot], "local");
  expect(removeSave(null, slot.id)).toBe(true);
  expect(openBook(null)).toEqual({ active: run, history: [], pending: [] });
  const next = snapshot(run, "Next game");
  cacheSaves(null, [next], "local");
  expect(openBook(null).history.map(s => s.id)).toEqual([next.id]);
});

it("replaces a queued upload with a deletion and ignores a late copy of that save", () => {
  const slot = snapshot(run, "Before kickoff");
  const keep = snapshot(run, "Before kickoff");
  cacheSaves("coach", [slot, keep], "local");
  cacheSaves("another", [slot], "confirmed");
  removeSave("coach", slot.id);
  cacheSaves("coach", [slot], "confirmed");
  const book = openBook("coach");
  expect(book.history.map(s => s.id)).toEqual([keep.id]);
  expect(book.pending).toContainEqual({ id: slot.id, deleted: true });
  removeSave("coach", slot.id, true);
  expect(openBook("coach").pending.map(s => s.id)).toEqual([keep.id]);
  expect(openBook("another").history.map(s => s.id)).toEqual([slot.id]);
});

it("drops a checkpoint deleted on another device but keeps saves made during refresh", () => {
  const old = snapshot(run, "Old");
  const pending = snapshot(run, "Offline");
  const fresh = snapshot(run, "Just made");
  cacheSaves("coach", [old], "confirmed");
  cacheSaves("coach", [pending], "local");
  const before = openBook("coach");
  cacheSaves("coach", [fresh], "confirmed");
  reconcileAccount("coach", before, []);
  const book = openBook("coach");
  expect(book.history.map(s => s.title).sort()).toEqual(["Just made", "Offline"]);
  expect(book.pending.map(s => s.id)).toEqual([pending.id]);
});

it("can show the previous autosave again after it rolls out of the newest twenty", () => {
  const prior = { ...snapshot(run), time: 1 };
  const newer = Array.from({ length: 20 }, (_, i) => ({ ...snapshot(run), time: i + 2 }));
  cacheSaves("coach", [prior], "confirmed");
  reconcileAccount("coach", openBook("coach"), newer);
  expect(openBook("coach").history.some(s => s.id === prior.id)).toBe(false);
  reconcileAccount("coach", openBook("coach"), [...newer.slice(1), prior]);
  expect(openBook("coach").history.at(-1)?.id).toBe(prior.id);
});
