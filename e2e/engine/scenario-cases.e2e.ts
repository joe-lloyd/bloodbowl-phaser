import type { TestInfo } from "@playwright/test";
import { expect, test } from "../support/engineTest";

import { SCENARIO_CASES } from "../../src/testing/cases";
import { runsForLayer, checkpointsForLayer } from "../../src/testing/scenarioCase";
import { runCaseInEngine } from "../../src/testing/adapters/engineAdapter";
import { summariseRun } from "../../src/testing/seeds/findVariantSeed";
import { writeDiagnosticBundle } from "../support/diagnostics";

type EngineRun = ReturnType<typeof runsForLayer>[number];

async function failedCheckpoints(run: EngineRun, testInfo: TestInfo): Promise<string[]> {
  const { scenarioCase, variant, key } = run;
  const observed = await runCaseInEngine(scenarioCase, variant);
  const failures: string[] = [];
  for (const checkpoint of checkpointsForLayer(scenarioCase, variant, "engine")) {
    try {
      checkpoint.assert(observed);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      const bundlePath = writeDiagnosticBundle(testInfo, {
        scenarioCase,
        variant,
        observed,
        failure: {
          checkpointId: checkpoint.id,
          checkpointDescription: checkpoint.description,
          message: detail,
        },
      });
      failures.push(
        `${key} failed checkpoint '${checkpoint.id}'\n` +
          `  expected: ${variant.expectedOutcome}\n` +
          `  actual:   ${detail}\n` +
          `  run was:  ${summariseRun(observed)}\n` +
          `  seed:     ${String(variant.seed)} (committed — refresh deliberately with 'pnpm e2e:seeds')\n` +
          `  replay:   pnpm e2e:replay ${scenarioCase.id} --variant ${variant.id}\n` +
          `  bundle:   ${bundlePath}`
      );
    }
  }
  return failures;
}

for (const run of runsForLayer(SCENARIO_CASES, "engine")) {
  test(`${run.key} — ${run.variant.expectedOutcome}`, async ({}, testInfo) => {
    expect(await failedCheckpoints(run, testInfo)).toEqual([]);
  });
}
