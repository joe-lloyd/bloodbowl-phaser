import * as fc from "fast-check";
import { expect, it } from "vitest";
import { lockIsStale } from "../../src/competition/teamHold";
import { newerSave, olderSave } from "../../src/game/persistence/newestSave";

const save = fc.option(fc.record({ savedAt: fc.nat({ max: 3 }), snapshot: fc.uuid() }));

it("hands back both match saves, the newer one first", async () => {
  await fc.assert(
    fc.property(save, save, (local, cloud) => {
      const newer = newerSave(local, cloud);
      const older = olderSave(local, cloud);
      const present = [local, cloud].filter((each) => each !== null);
      expect([newer, older].filter((each) => each !== null)).toHaveLength(present.length);
      expect(new Set([newer, older, null])).toEqual(new Set([local, cloud, null]));
      for (const { savedAt } of present) expect(newer?.savedAt).toBeGreaterThanOrEqual(savedAt);
    })
  );
});

const id = fc.constantFrom("a", "b", "c");
const competition = fc.record(
  {
    type: fc.constantFrom("league" as const, "tournament" as const),
    status: fc.constantFrom("draft" as const, "active" as const, "complete" as const),
    entrants: fc.array(fc.record({ id, teamId: id, withdrawn: fc.boolean() }), { maxLength: 4 }),
    offSeason: fc.record({ dropped: fc.array(id, { maxLength: 2 }) }),
    nextSeasonId: fc.constantFrom("", "next"),
  },
  { requiredKeys: ["type", "status", "entrants"] }
);

type League = typeof competition extends fc.Arbitrary<infer Made> ? Made : never;

const ownEntries = (league: League) => league.entrants.filter(({ teamId }) => teamId === "a");

const plays = (league: League) =>
  league.status !== "complete" && ownEntries(league).some(({ withdrawn }) => !withdrawn);

const waitsForNextSeason = (league: League) =>
  league.type === "league" &&
  league.offSeason !== undefined &&
  !league.nextSeasonId &&
  ownEntries(league).some((entrant) => !league.offSeason?.dropped.includes(entrant.id));

it("never releases a team that still plays or waits for its league's next season", async () => {
  await fc.assert(
    fc.property(competition, (league) => {
      const needed = [plays, waitsForNextSeason].some((reason) => reason(league));
      expect(lockIsStale({ id: "a" }, league)).toBe(!needed);
    }),
    { numRuns: 1000 }
  );
});
