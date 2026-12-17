import { beforeEach, expect, it } from "vitest";
import { cacheSaves, openBook, snapshot } from "../../src/boundary/careerBook";
import type { Career } from "../../src/boundary/career";
import { RosterName } from "../../src/types/Team";

const run: Career = {
  name: "Renn", club: "Rags", origin: "Human", crew: RosterName.HUMAN, talent: "Dodge", results: [],
};

beforeEach(() => { localStorage.clear(); });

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
