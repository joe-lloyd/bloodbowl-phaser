import { describe, expect, it } from "vitest";
import {
  inLookOrder,
  stopWhenClear,
} from "../../scripts/coach/policy-study/clearSign";
import { studyJob } from "../../training/server/jobs";

const LUCKY_PASSES = [
  { roll: "Pass", side: 0 as const, rolls: 2, successes: 2, chance: 1 },
  { roll: "Pass", side: 1 as const, rolls: 2, successes: 0, chance: 1 },
];

type Match = Parameters<typeof stopWhenClear>[0]["read"];

function pairsPlayed(evens: ReturnType<Match>, odds: ReturnType<Match>) {
  const ids = Array.from({ length: 100 }, (_, i) => String(i));
  const stop = stopWhenClear({
    jobs: ids.map((id) => ({ id, pair: `pair ${id}` })),
    saved: ids.slice(0, 10),
    sure: 0.99,
    read: (id) => (Number(id) % 2 === 0 ? evens : odds),
  });
  for (let i = 10; i < ids.length; i += 2)
    if ([i + 1, i].some((id) => stop.enough(String(id)))) break;
  return stop.played().size;
}

const draw = { score: [1, 1], luck: [], candidateSide: 0 } satisfies ReturnType<Match>;

describe("stopping a study once its answer is clear", () => {
  it("drops a losing step at the first look", () => {
    expect(pairsPlayed({ ...draw, score: [0, 1] }, draw)).toBe(40);
  });

  it("plays at least half the pairs of a winning step", () => {
    const win = { ...draw, score: [0, 1], candidateSide: 1 } satisfies ReturnType<Match>;
    expect(pairsPlayed(win, draw)).toBe(60);
  });

  it("plays every pair when dice luck explains the wins", () => {
    const lucky = { ...draw, luck: LUCKY_PASSES };
    expect(pairsPlayed({ ...lucky, score: [2, 1] }, lucky)).toBe(100);
  });

  it("stops a step's confirmation and never the replication of a flagged bucket", () => {
    const context = { id: "loop", folder: "/runs/loop", seed: 7, fleet: "/fleet.sh" };
    const sure = [[], ["Dwarf"]].map((rosters) => studyJob("sevens", rosters, context).env["BB7_STOP_SURE"]);
    expect(sure).toEqual(["0.99", "0"]);
  });

  it("plays the pairs in the look order the Hard labs use", () => {
    const jobs = Array.from({ length: 8 }, (_, i) => ({ pair: `confirm-0-11-${String(i)}` }));
    expect(inLookOrder(jobs).map(({ pair }) => pair.at(-1)).join("")).toBe("16270543");
  });
});
