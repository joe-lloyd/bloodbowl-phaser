import * as fc from "fast-check";
import { expect, it } from "vitest";
import { lockIsStale } from "../../src/competition/teamHold";
import { currentMatch, otherMatch } from "../../src/game/persistence/newestSave";

const save = fc.option(
  fc.record({
    savedAt: fc.nat({ max: 3 }),
    rng: fc.record({ initialSeed: fc.nat({ max: 3 }) }),
    snapshot: fc.uuid(),
  })
);

const present = <Match>(matches: readonly (Match | null)[]) => matches.filter((match) => match !== null);

it("offers the newest match and leaves another one out only for a newer one", async () => {
  await fc.assert(
    fc.property(save, save, save, (device, account, parked) => {
      const current = currentMatch(device, account, parked);
      const other = otherMatch(device, account, parked);
      const offered = present([current, other]);
      const left = present([device, account, parked]).filter(
        (match) => offered.every(({ rng }) => rng.initialSeed !== match.rng.initialSeed)
      );
      const seeds = offered.map(({ rng }) => rng.initialSeed);
      expect(new Set(seeds).size).toBe(seeds.length);
      for (const match of left) for (const { savedAt } of offered) expect(savedAt).toBeGreaterThanOrEqual(match.savedAt);
      expect([device, account, parked, null]).toContain(current);
      expect([device, account, parked, null]).toContain(other);
    }),
    { numRuns: 1000 }
  );
});

const early = { savedAt: 1, rng: { initialSeed: 7 }, snapshot: "early" };
const late = { savedAt: 9, rng: { initialSeed: 7 }, snapshot: "late" };
const cup = { savedAt: 5, rng: { initialSeed: 8 }, snapshot: "cup" };
const friendly = { savedAt: 3, rng: { initialSeed: 9 }, snapshot: "friendly" };

it.each([
  { when: "nothing is saved", device: null, account: null, parked: null, current: null, other: null },
  { when: "only this device has one", device: cup, account: null, parked: null, current: cup, other: null },
  { when: "the account has an older copy of it", device: late, account: early, parked: null, current: late, other: null },
  { when: "the account has a newer copy of it", device: early, account: late, parked: null, current: late, other: null },
  { when: "the account has another one", device: cup, account: friendly, parked: null, current: cup, other: friendly },
  { when: "the account has a newer other one", device: friendly, account: cup, parked: null, current: cup, other: friendly },
  { when: "one was kept from before", device: late, account: early, parked: cup, current: late, other: cup },
  { when: "the kept one is all that is left", device: null, account: null, parked: cup, current: cup, other: null },
  { when: "this device moved the kept one on", device: late, account: cup, parked: early, current: late, other: cup },
  { when: "there are three", device: friendly, account: late, parked: cup, current: late, other: cup },
])("picks the matches to offer when $when", ({ device, account, parked, current, other }) => {
  expect(currentMatch(device, account, parked)).toBe(current);
  expect(otherMatch(device, account, parked)).toBe(other);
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
