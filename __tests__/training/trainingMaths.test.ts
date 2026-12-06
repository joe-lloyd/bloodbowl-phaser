import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import type { LabResult } from "../../training/boundary/schemas";
import { judgeStep } from "../../training/server/acceptance";
import { varietyFileSchema } from "../../scripts/coach/training-loop/varietyFile";
import { guardRows, richness } from "../../training/server/coverageGuard";
import {
  changesOf,
  drawSigns,
  gradientOf,
  moved,
  PERTURBATION,
  stepSize,
  TUNED,
  unitSchema,
} from "../../training/server/spsa";

const SHIPPED = { weights: {}, rosters: {}, gameTypes: {} };
const SIGNS = {
  safeMove: 1,
  knockdown: -1,
  kickDepth: 1,
  targetStrength: 1,
} as const;

const LABELS: Record<string, string> = {
  "dodge_share:none": "No Dodge",
  "mean_ma:low": "Mean MA under 5.5",
};

function lab(
  pooled: number,
  buckets: [string, number, number][] = [],
  dwarf = 0
): LabResult {
  return {
    kind: "lab",
    stage: "study",
    gameType: "street-bowl",
    games: 5376,
    pooled: { value: pooled, low: pooled - 0.01, high: pooled + 0.01 },
    buckets: buckets.map(([id, high, games]) => ({
      id,
      label: LABELS[id] ?? id,
      games,
      change: { value: high - 0.05, low: high - 0.1, high },
      scored: games >= 60,
      flagged: games >= 60 && high < 0,
      rosters: ["Dwarf"],
    })),
    featuresRecorded: true,
    rosters: [
      {
        roster: "Dwarf",
        games: 168,
        blocks: 42,
        change: dwarf,
        interval: { low: dwarf - 0.1, high: dwarf - 0.01 },
      },
    ],
  };
}

const use = (actions: Record<string, number>) => ({
  matches: 4,
  actions,
  skills: { Block: 2 },
});

const blocks = (
  candidate: Record<string, number>,
  frozen: Record<string, number>
) =>
  ["b1", "b2", "b3", "b4", "b5"].map((block) => ({
    block,
    candidate: use(candidate),
    frozen: use(frozen),
  }));

const variety = (rosters: Record<string, ReturnType<typeof blocks>>) =>
  varietyFileSchema.parse({ format: "bb7-variety", rosters });

const parseLine = (line: string): unknown => parseJson(line, z.unknown());

const at = (change: number, error: number, units = 2000) =>
  stepSize({ units, games: units * 8, change, error }, PERTURBATION);

describe("training loop step maths", () => {
  it("tunes every weight with room to move and leaves the fixed ones", () => {
    expect(TUNED).toHaveLength(56);
    expect(TUNED).not.toContain("touchdown");
    expect(TUNED).not.toContain("flank");
    expect(TUNED).not.toContain("kickWide");
  });

  it("moves shares on the odds scale and the rest by a factor, inside their bounds", () => {
    const plus = moved(SHIPPED, {
      gameType: "street-bowl",
      signs: SIGNS,
      by: 0.2,
    });
    expect(plus).toEqual({
      weights: {},
      rosters: {},
      gameTypes: {
        "street-bowl": {
          safeMove: 0.934,
          knockdown: 9.82,
          targetStrength: 1.22,
        },
      },
    });
    expect(changesOf(SHIPPED, plus, "street-bowl")).toEqual([
      { gameType: "street-bowl", weight: "safeMove", from: 0.92, to: 0.934 },
      { gameType: "street-bowl", weight: "knockdown", from: 12, to: 9.82 },
      { gameType: "street-bowl", weight: "targetStrength", from: 1, to: 1.22 },
    ]);
  });

  it("keeps another game type's weights when it moves one", () => {
    const sevens = { ...SHIPPED, gameTypes: { sevens: { cageKeep: 25 } } };
    const minus = moved(sevens, {
      gameType: "street-bowl",
      signs: SIGNS,
      by: -0.2,
    });
    expect(minus.gameTypes).toEqual({
      sevens: { cageKeep: 25 },
      "street-bowl": {
        safeMove: 0.904,
        knockdown: 14.7,
        targetStrength: 0.819,
        kickDepth: 4.91,
      },
    });
  });

  it("draws one sign per tuned weight from the round's seed", () => {
    const signs = drawSigns(1_800_000_000);
    expect(Object.keys(signs)).toEqual(TUNED);
    expect([signs.safeScore, signs.sureBlock, signs.knockdown]).toEqual([
      1, -1, 1,
    ]);
    expect(drawSigns(1_800_000_000)).toEqual(signs);
  });

  it("measures plus against minus over the clean units the fleet wrote", () => {
    const lines = [
      '{"unit":1,"plus":[1,1,0,1],"minus":[0,1,0,0],"excluded":false}',
      '{"unit":2,"plus":[0.5,0.5,0.5,0.5],"minus":[0.5,0.5,0.5,0.5],"excluded":false}',
      '{"unit":3,"plus":[1,1,1,1],"minus":[0,0,0,0],"excluded":true}',
    ];
    const units = lines.map((line) => unitSchema.parse(parseLine(line)));
    expect(gradientOf(units)).toEqual({
      units: 2,
      games: 16,
      change: 0.5,
      error: 0.5,
    });
  });

  it("steps up to the perturbation, in proportion to how sure the round is", () => {
    expect(at(0.5, 0.5)).toBe(0.1);
    expect(at(0.03, 0.01)).toBe(0.2);
    expect(at(-0.02, 0.01)).toBe(-0.2);
    expect(at(0.005, 0.01)).toBeNull();
    expect(at(0.03, 0.01, 1)).toBeNull();
  });
});

describe("coverage guard", () => {
  it("counts the distinct uses expected in a sample of team-matches", () => {
    expect(richness(4, [2, 4, 0], 2)).toBeCloseTo(1.8333, 4);
    expect(richness(10, [1], 3)).toBeCloseTo(0.3, 6);
  });

  it("flags a team that stops using an action in every block", () => {
    const [row] = guardRows(
      variety({
        Dwarf: blocks(
          { "declare:move": 4 },
          { "declare:move": 4, "declare:pass": 4 }
        ),
      })
    );
    expect(row).toEqual({
      roster: "Dwarf",
      actions: { candidate: 1, current: 2, interval: { low: -1, high: -1 } },
      skills: { candidate: 1, current: 1, interval: { low: 0, high: 0 } },
    });
  });

  it("gives no interval to a team in fewer than five blocks", () => {
    const [row] = guardRows(
      variety({ Orc: blocks({ "declare:move": 4 }, {}).slice(0, 2) })
    );
    expect(row?.actions).toEqual({ candidate: 1, current: 0, interval: null });
  });
});

describe("acceptance rule", () => {
  const steady = guardRows(
    variety({ Dwarf: blocks({ "declare:move": 4 }, { "declare:move": 4 }) })
  );

  it("rejects a step whose pooled change is below zero", () => {
    expect(
      judgeStep({
        confirmation: lab(-0.004),
        guard: steady,
        replications: [],
      })
    ).toEqual({
      kind: "reject",
      reason: "The pooled change is -0.4, below zero.",
    });
  });

  it("rejects a step that narrows a team's play", () => {
    const narrower = guardRows(
      variety({
        Dwarf: blocks(
          { "declare:move": 4 },
          { "declare:move": 4, "declare:pass": 4 }
        ),
      })
    );
    expect(
      judgeStep({
        confirmation: lab(0.01),
        guard: narrower,
        replications: [],
      })
    ).toEqual({
      kind: "reject",
      reason: "Dwarf uses fewer distinct actions per 100 team-matches.",
    });
  });

  it("replicates a team-feature bucket flagged wholly below zero before judging it", () => {
    const confirmation = lab(0.01, [
      ["dodge_share:none", -0.01, 400],
      ["mean_ma:low", 0.08, 400],
    ]);
    expect(
      judgeStep({ confirmation, guard: steady, replications: [] })
    ).toMatchObject({
      kind: "replicate",
      bucket: { id: "dodge_share:none", rosters: ["Dwarf"] },
    });
    const stands = lab(-0.02, [["dodge_share:none", -0.002, 90]]);
    expect(
      judgeStep({
        confirmation,
        guard: steady,
        replications: [{ bucket: "dodge_share:none", result: stands }],
      })
    ).toEqual({
      kind: "reject",
      reason:
        "No Dodge is wholly below zero in the confirmation and its replication.",
    });
    const clears = lab(0, [["dodge_share:none", 0.04, 90]]);
    expect(
      judgeStep({
        confirmation,
        guard: steady,
        replications: [{ bucket: "dodge_share:none", result: clears }],
      })
    ).toEqual({
      kind: "accept",
      reason:
        "It passes the ship rule and the coverage guard; replication cleared No Dodge.",
    });
  });

  it("accepts a step whose roster and small bucket lie below zero", () => {
    const confirmation = lab(0, [["mean_ma:low", -0.02, 59]], -0.2);
    expect(
      judgeStep({ confirmation, guard: steady, replications: [] })
    ).toEqual({
      kind: "accept",
      reason: "It passes the ship rule and the coverage guard.",
    });
  });
});
