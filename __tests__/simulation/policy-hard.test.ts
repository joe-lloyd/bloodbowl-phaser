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
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { heuristicCoach } from "../../src/simulation/coaches/heuristic";
import {
  DEFAULT_WEIGHTS,
  GAME_TYPE_WEIGHTS,
  ROSTER_WEIGHTS,
} from "../../src/simulation/ai/weights";
import { createSearchCoach } from "../../src/simulation/ai/search";
import type * as SearchModule from "../../src/simulation/ai/search";
import {
  candidateFor,
  frozenOpponent,
  readCandidateKind,
  readHardSamples,
} from "../../scripts/coach/policy-study/candidate";

vi.mock("../../src/simulation/ai/search", async (importOriginal) => {
  const search = await importOriginal<typeof SearchModule>();
  return { ...search, createSearchCoach: vi.fn(search.createSearchCoach) };
});

const DEFAULTS = {
  weights: DEFAULT_WEIGHTS,
  rosters: ROSTER_WEIGHTS,
  gameTypes: GAME_TYPE_WEIGHTS,
};

function standInFrozenTree(asked: unknown[]) {
  return {
    makeCoach: (name: string) => {
      asked.push("makeCoach " + name);
      return heuristicCoach;
    },
    createSearchCoach: (options: unknown) => {
      asked.push(options);
      return heuristicCoach;
    },
    BUDGETS: { hard: { samples: 8, options: 4 } },
  };
}

describe("the lab's Hard sample budget", () => {
  it("builds the candidate's Hard at the requested sample count", () => {
    const hard = readCandidateKind("hard");
    candidateFor(hard, DEFAULTS, { samples: 4, cutAtHandOver: false });
    candidateFor(hard, DEFAULTS, { samples: null, cutAtHandOver: false });

    expect(vi.mocked(createSearchCoach).mock.calls).toEqual([
      [
        {
          name: "hard-candidate",
          budget: { samples: 4, options: 4 },
          weights: DEFAULT_WEIGHTS,
        },
      ],
      [
        {
          name: "hard-candidate",
          budget: { samples: 24, options: 4, cutAtHandOver: true },
          weights: DEFAULT_WEIGHTS,
        },
      ],
    ]);
  });

  it("builds the frozen Hard from the frozen tree's own search", () => {
    const asked: unknown[] = [];
    const tree = standInFrozenTree(asked);
    frozenOpponent(tree, "hard", 4);
    frozenOpponent(tree, "hard", null);
    frozenOpponent(tree, "legend", 4);

    expect(asked).toEqual([
      { budget: { samples: 4, options: 4 } },
      "makeCoach hard",
      "makeCoach legend",
    ]);
  });

  it("refuses a count a frozen tree without the search cannot take", () => {
    const tree = { makeCoach: () => heuristicCoach };

    expect(() => frozenOpponent(tree, "hard", 4)).toThrow(
      "The frozen tree cannot build Hard at a sample count"
    );
    expect(frozenOpponent(tree, "hard", null)).toBe(heuristicCoach);
  });

  it("takes a count only for a run with a Hard side", () => {
    expect(
      readHardSamples("4", { candidate: "planner", opponent: "hard" })
    ).toBe(4);
    expect(
      readHardSamples("", { candidate: "hard", opponent: "planner" })
    ).toBeNull();
    expect(() =>
      readHardSamples("4", { candidate: "planner", opponent: "planner" })
    ).toThrow("--hard-samples needs a Hard candidate or opponent");
    expect(() =>
      readHardSamples("0", { candidate: "hard", opponent: "hard" })
    ).toThrow("--hard-samples must be a whole number above zero");
  });

  it("refuses roster and game-type weights for the Hard candidate", () => {
    expect(() => candidateFor("hard", { ...DEFAULTS, rosters: {} }, { samples: 4, cutAtHandOver: false })).toThrow(
      "--candidate hard takes no roster or game-type weights"
    );
  });
});

const PAIR = "confirm-0-11-0";
const manifest = z.object({
  candidate: z.string(),
  opponent: z.string(),
  hardSamples: z.number().nullable(),
  jobs: z.array(z.object({ id: z.string(), candidateSide: z.number() })),
});
const trace = z.object({
  recording: z.object({ coaches: z.tuple([z.string(), z.string()]) }),
});

function runLab(out: string, samples: string) {
  execFileSync(
    "pnpm",
    [
      "exec",
      "tsx",
      "scripts/coach/policy-study/run.ts",
      "--lab",
      "--candidate",
      "hard",
      "--opponent",
      "hard",
      "--hard-samples",
      samples,
      "--baseline",
      ".",
      "--blocks",
      "1",
      "--workers",
      "1",
      "--seed-base",
      "31000000",
      "--out",
      out,
    ],
    { stdio: "pipe" }
  );
}

describe("a Hard lab run", () => {
  it("plays the candidate at Hard and refuses to resume at another count", () => {
    const out = mkdtempSync(path.join(tmpdir(), "bb7-hard-samples-"));
    try {
      mkdirSync(path.join(out, "games"));
      for (let leg = 1; leg < 8; leg++)
        writeFileSync(
          path.join(out, "games", `${PAIR}-${String(leg)}.json`),
          ""
        );
      runLab(out, "1");
      const saved = parseJson(
        readFileSync(path.join(out, "manifest.json"), "utf8"),
        manifest
      );
      const played = parseJson(
        gunzipSync(
          readFileSync(path.join(out, "traces", `${PAIR}-0.json.gz`))
        ).toString("utf8"),
        trace
      );

      expect([
        saved.candidate,
        saved.opponent,
        saved.hardSamples,
        saved.jobs[0]?.candidateSide,
        played.recording.coaches,
      ]).toEqual(["hard", "hard", 1, 0, ["hard-candidate", "planner-frozen"]]);
      expect(() => {
        runLab(out, "2");
      }).toThrow("Source or schedule changed; use a fresh output directory");
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 300_000);
});
