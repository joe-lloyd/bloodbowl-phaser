import { describe } from "vitest";
import { RULE_SCENARIOS } from "../../../src/data/ruleScenarios";
import { ruleOutcomeTest } from "../../utils/rule-outcomes";

for (const entry of RULE_SCENARIOS) {
  describe(`rule catalog: ${entry.skill}`, () => {
    for (const config of entry.configs) {
      for (const outcome of config.outcomes) {
        ruleOutcomeTest(config, outcome, `${config.id} → ${outcome.id}`);
      }
    }
  });
}
