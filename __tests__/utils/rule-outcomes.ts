import { describe, expect, it } from "vitest";
import { findSeed, type RuleConfig } from "../../src/game/rules-lab";

type RuleOutcome = RuleConfig["outcomes"][number];

export function ruleOutcomeTest(
  config: RuleConfig,
  outcome: RuleOutcome,
  title = outcome.id
) {
  it.each([title])("%s", async () => {
    const found = await findSeed(config, outcome.id);

    const again = await findSeed(config, outcome.id);
    expect(again.seed).toBe(found.seed);
    outcome.verify?.(found.result);
  });
}

export function describeRuleOutcomes(label: string, configs: RuleConfig[]) {
  for (const config of configs) {
    describe(`${label}: ${config.id}`, () => {
      for (const outcome of config.outcomes) {
        ruleOutcomeTest(config, outcome);
      }
    });
  }
}
