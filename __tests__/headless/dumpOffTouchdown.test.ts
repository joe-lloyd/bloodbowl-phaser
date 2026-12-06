import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { PASSING_RULE_SCENARIOS } from "../../src/data/ruleScenarios/passing";
import { runRuleConfig } from "../../src/game/rules-lab/runner";
import { type RuleConfig } from "../../src/game/rules-lab/types";
import { GameEventNames } from "../../src/types/events";
import { SkillType } from "../../src/types/Skills";

const base = fixtureValue(
  fixtureValue(
    PASSING_RULE_SCENARIOS.find((entry) => entry.skill === SkillType.DUMP_OFF)
  ).configs.find((c) => c.id === "dump-off-before-block")
);

const intoTheEndZone: RuleConfig = {
  ...base,
  id: "dump-off-into-the-end-zone",
  setup: {
    ...base.setup,
    team1Placements: [{ playerIndex: 0, x: 3, y: 5 }],
    team2Placements: [
      { playerIndex: 0, x: 2, y: 5, skills: [SkillType.DUMP_OFF] },
      { playerIndex: 1, x: 0, y: 5 },
    ],
    ballPosition: { x: 2, y: 5 },
  },
};

const SCORING_SEEDS = [5, 20, 30];

describe("a Dump-Off caught in the end zone", () => {
  it.each(SCORING_SEEDS)(
    "scores on seed %i, and the block it interrupted rolls no dice",
    async (seed) => {
      const { events } = await runRuleConfig(intoTheEndZone, seed);

      expect(events.some((e) => e.name === GameEventNames.Touchdown)).toBe(
        true
      );
      expect(
        events.some((e) => e.name === GameEventNames.BlockDiceRolled)
      ).toBe(false);
    }
  );
});
