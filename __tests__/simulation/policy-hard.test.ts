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
  candidateBudget,
  candidateFor,
  frozenOpponent,
  readCandidateKind,
  readCandidateShape,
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
  it("builds the candidate's Hard at the requested sample count or shape", () => {
    const hard = readCandidateKind("hard");
    candidateFor(hard, DEFAULTS, candidateBudget(null, 4));
    candidateFor(hard, DEFAULTS, candidateBudget(null, null));
    candidateFor(
      hard,
      DEFAULTS,
      candidateBudget(readCandidateShape("6x6", hard), 4)
    );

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
          budget: { samples: 8, options: 4 },
          weights: DEFAULT_WEIGHTS,
        },
      ],
      [
        {
          name: "hard-candidate",
          budget: { samples: 6, options: 6 },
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

  it("reads a search shape only for a Hard candidate", () => {
    expect(readCandidateShape("10x6", "hard")).toEqual({
      samples: 10,
      options: 6,
    });
    expect(readCandidateShape("", "planner")).toBeNull();
    for (const bad of ["6", "6x1", "0x6", "6x6x6"])
      expect(() => readCandidateShape(bad, "hard")).toThrow(
        "--candidate-shape must be SAMPLESxPLANS with at least 1 sample and 2 plans, such as 6x6"
      );
    expect(() => readCandidateShape("6x6", "planner")).toThrow(
      "--candidate-shape needs --candidate hard"
    );
  });

  it("refuses roster and game-type weights for the Hard candidate", () => {
    expect(() =>
      candidateFor(
        "hard",
        { ...DEFAULTS, rosters: {} },
        candidateBudget(null, 4)
      )
    ).toThrow("--candidate hard takes no roster or game-type weights");
  });
});

const PAIR = "confirm-0-11-0";
const manifest = z.object({
  candidate: z.string(),
  opponent: z.string(),
  hardSamples: z.number().nullable(),
  candidateShape: z.object({ samples: z.number(), options: z.number() }),
  jobs: z.array(z.object({ id: z.string(), candidateSide: z.number() })),
});
const trace = z.object({
  recording: z.object({ coaches: z.tuple([z.string(), z.string()]) }),
});

function runLab(out: string, search: string[]) {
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
      ...search,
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
  it("plays the candidate at Hard and refuses to resume at another count or shape", () => {
    const out = mkdtempSync(path.join(tmpdir(), "bb7-hard-samples-"));
    try {
      mkdirSync(path.join(out, "games"));
      for (let leg = 1; leg < 8; leg++)
        writeFileSync(
          path.join(out, "games", `${PAIR}-${String(leg)}.json`),
          ""
        );
      runLab(out, ["--hard-samples", "1", "--candidate-shape", "1x2"]);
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
        saved.candidateShape,
        saved.jobs[0]?.candidateSide,
        played.recording.coaches,
      ]).toEqual([
        "hard",
        "hard",
        1,
        { samples: 1, options: 2 },
        0,
        ["hard-candidate", "planner-frozen"],
      ]);
      for (const search of [
        ["--hard-samples", "2", "--candidate-shape", "1x2"],
        ["--hard-samples", "1", "--candidate-shape", "1x3"],
      ])
        expect(() => {
          runLab(out, search);
        }).toThrow("Source or schedule changed; use a fresh output directory");
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 300_000);
});
