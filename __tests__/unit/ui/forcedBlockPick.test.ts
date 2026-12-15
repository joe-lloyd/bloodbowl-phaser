import { describe, expect, it } from "vitest";
import { forcedBlockPick } from "../../../src/ui/components/hud/forcedBlockPick";
import type {
  BlockResultType,
  BlockRollData,
} from "../../../src/services/BlockResolutionService";

function rolled(
  faces: BlockResultType[],
  extra: Partial<BlockRollData> = {}
): BlockRollData {
  return {
    attackerId: "attacker",
    defenderId: "defender",
    numDice: faces.length,
    isAttackerChoice: true,
    results: faces.map((type) => ({ type, icon: "", label: type })),
    ...extra,
  };
}

describe("a block roll that leaves nothing to choose", () => {
  it.each<{ name: string; roll: BlockRollData; picked: number | null }>([
    { name: "two matching dice", roll: rolled(["push", "push"]), picked: 0 },
    { name: "a single die", roll: rolled(["both-down"]), picked: 0 },
    { name: "two different dice", roll: rolled(["pow", "both-down"]), picked: null },
    { name: "pow beside pow-dodge", roll: rolled(["pow", "pow-dodge"]), picked: null },
    {
      name: "matching dice with a team re-roll left",
      roll: rolled(["push", "push"], { teamRerollAvailable: true }),
      picked: null,
    },
    {
      name: "matching dice with Pro",
      roll: rolled(["push", "push"], { proAvailable: true }),
      picked: null,
    },
    {
      name: "matching dice with Brawler",
      roll: rolled(["both-down", "both-down"], { brawlerAvailable: true }),
      picked: null,
    },
    {
      name: "matching dice with a veteran re-roll",
      roll: rolled(["skull", "skull"], { veteranRerollAvailable: true }),
      picked: null,
    },
    {
      name: "matching dice the blocker may still re-roll",
      roll: rolled(["skull", "skull"], { choiceStage: "attacker-reroll" }),
      picked: null,
    },
  ])("$name picks $picked", ({ roll, picked }) => {
    expect(forcedBlockPick(roll)).toBe(picked);
  });
});
