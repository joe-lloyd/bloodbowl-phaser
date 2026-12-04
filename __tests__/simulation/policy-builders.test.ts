import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { labInventory } from "../../scripts/coach/policy-lab/teams";
import {
  loadFrozenSide,
  sideShops,
} from "../../scripts/coach/policy-study/builders";
import { playStudyGame } from "../../scripts/coach/catalogue-study/play";
import { openTrace } from "../../scripts/coach/catalogue-study/replay";
import type { StudyJob } from "../../scripts/coach/catalogue-study/model";
import { computerInducementPurchases } from "../../src/game/inducements/computerPurchases";

const thisTree = (file: string) => pathToFileURL(path.resolve(file)).href;
const treeWithoutBuilders = () => thisTree("src/game/variants/gameTypes.ts");

describe("lab teams from each side's own tree", () => {
  it("builds the frozen side's lab teams and shop from the frozen tree", async () => {
    const variants = labInventory();
    const frozen = fixtureValue(
      await loadFrozenSide(
        thisTree,
        "sevens",
        variants.map((v) => v.id)
      )
    );
    const variant = fixtureValue(variants.at(-1));

    expect([
      frozen.team(variant.id),
      sideShops(0, frozen)[0],
      sideShops(1, frozen)[1],
    ]).toEqual([variant.team, computerInducementPurchases, computerInducementPurchases]);
    expect(() => frozen.team("no-such-team")).toThrow(
      "The frozen tree builds no lab team no-such-team"
    );
    await expect(
      loadFrozenSide(thisTree, "sevens", ["no-such-team"])
    ).rejects.toThrow("The frozen tree builds no lab team no-such-team");
  });

  it("falls back to the candidate's teams for a frozen tree that exports no builder", async () => {
    await expect(
      loadFrozenSide(treeWithoutBuilders, "sevens", ["any"])
    ).resolves.toBeNull();
  });

  it("lets each side shop with its own list", async () => {
    const out = mkdtempSync(path.join(tmpdir(), "bb7-lab-own-shops-"));
    try {
      const job: StudyJob = {
        id: "halfling-buys-nothing",
        cohort: "calibration",
        pair: "halfling-dwarf",
        seed: 30_000_004,
        templates: ["halfling-best-stuff-roster", "dwarf-1-reroll"],
        coaches: ["heuristic", "heuristic"],
        receivingSide: 0,
        inducements: true,
      };
      await playStudyGame(job, out, {
        shops: [() => [], computerInducementPurchases],
      });
      const { steps } = openTrace(
        path.join(out, "traces", job.id + ".json.gz")
      ).recording;
      const setup = steps.findIndex(
        (step) => step.command.type === "start-setup"
      );

      expect(steps.slice(0, setup).map((step) => step.command)).toEqual([
        { type: "confirm-inducements", teamId: "team1" },
        { type: "confirm-inducements", teamId: "team2" },
      ]);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 60_000);
});
