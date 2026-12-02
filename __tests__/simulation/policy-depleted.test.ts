import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { labInventory } from "../../scripts/coach/policy-lab/teams";
import {
  policySchedule,
  withDepletedPairs,
} from "../../scripts/coach/policy-study/schedule";

const OUT = "--out";
const job = z.object({
  id: z.string(),
  pair: z.string(),
  leg: z.number(),
  depleted: z.boolean(),
  absent: z.tuple([z.array(z.number()), z.array(z.number())]).optional(),
  templates: z.tuple([z.string(), z.string()]),
});
const manifest = z.object({ jobs: z.array(job) });
const player = z.object({ number: z.number() });
const trace = z.object({
  initial: z.object({
    teams: z.array(z.object({ players: z.array(player) })),
  }),
  recording: z.object({ steps: z.array(z.unknown()) }),
});

function runLab(out: string) {
  execFileSync(
    "pnpm",
    [
      "exec",
      "tsx",
      "scripts/coach/policy-study/run.ts",
      "--lab",
      "--baseline",
      ".",
      "--blocks",
      "2",
      "--workers",
      "1",
      "--seed-base",
      "30000000",
      OUT,
      out,
    ],
    { stdio: "pipe" }
  );
}

describe("the lab's depleted leg", () => {
  it("starts both teams of a depleted pair without their best ball carriers", () => {
    const out = mkdtempSync(path.join(tmpdir(), "bb7-depleted-"));
    try {
      mkdirSync(path.join(out, "games"));
      for (let leg = 0; leg < 8; leg++)
        for (const pair of ["confirm-0-11-0", "confirm-2-11-0"])
          if (leg > 0 || pair === "confirm-0-11-0")
            writeFileSync(
              path.join(out, "games", `${pair}-${String(leg)}.json`),
              ""
            );
      runLab(out);
      const jobs = parseJson(
        readFileSync(path.join(out, "manifest.json"), "utf8"),
        manifest
      ).jobs;
      expect(jobs).toHaveLength(16);
      expect(
        jobs.slice(0, 8).map((j) => [j.pair, j.depleted, j.absent])
      ).toEqual(
        Array.from({ length: 8 }, () => ["confirm-0-11-0", false, undefined])
      );
      expect(jobs.slice(8).map((j) => [j.leg, j.depleted, j.absent])).toEqual([
        [0, true, [[5], [2]]],
        [1, true, [[2], [5]]],
        [2, true, [[5], [2]]],
        [3, true, [[2], [5]]],
        [4, true, [[5], [2]]],
        [5, true, [[2], [5]]],
        [6, true, [[5], [2]]],
        [7, true, [[2], [5]]],
      ]);
      expect(jobs[8]?.templates).toEqual([
        "amazon-amazons-0rr",
        "chaos-dwarf-minotaur-1-reroll",
      ]);
      const played = parseJson(
        gunzipSync(
          readFileSync(path.join(out, "traces", "confirm-2-11-0-0.json.gz"))
        ).toString("utf8"),
        trace
      );
      expect(
        played.initial.teams.map((team) => team.players.map((p) => p.number))
      ).toEqual([
        [1, 2, 3, 4, 6, 7, 8],
        [1, 3, 4, 5, 6, 7],
      ]);
      const steps = JSON.stringify(played.recording.steps);
      expect(steps).not.toContain('"team1-player-5"');
      expect(steps).not.toContain('"team2-player-2"');
      expect(steps).toContain('"team1-player-6"');
      expect(steps).toContain('"team2-player-3"');
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 180_000);

  it("depletes one pair in eight, alternating one and two carriers, and leaves the rest full", () => {
    const variants = labInventory("sevens");
    const teams = new Map(variants.map((v) => [v.id, v.team]));
    const jobs = withDepletedPairs(
      policySchedule(variants, false, 30_000_000, true),
      (id) => fixtureValue(teams.get(id))
    );
    const first = (pair: string) => jobs.find((j) => j.pair === pair);
    expect(new Set(jobs.map((j) => j.pair)).size).toBe(672);
    expect(
      new Set(jobs.filter((j) => j.depleted).map((j) => j.pair)).size
    ).toBe(84);
    const missing = (pair: string) =>
      first(pair)?.absent?.map((numbers) => numbers.length);
    expect(first("confirm-0-11-0")).toMatchObject({ depleted: false });
    expect(missing("confirm-0-11-0")).toBeUndefined();
    expect(missing("confirm-0-11-2")).toEqual([1, 1]);
    expect(missing("confirm-0-11-20")).toEqual([2, 2]);
  });
});
