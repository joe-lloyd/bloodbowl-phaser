import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { quietEngine } from "../../src/boundary/simulationLog.ts";
import { playStudyGame } from "../coach/catalogue-study/play.ts";

quietEngine();

async function study(job, mode) {
  process.env.BB_SIM_ENGINE = mode;
  const dir = mkdtempSync(join(tmpdir(), "study-"));
  try {
    const { ms, ...result } = await playStudyGame(job, dir);
    const file = readFileSync(join(dir, "traces", `${job.id}.json.gz`));
    const { recording } = JSON.parse(gunzipSync(file).toString());
    return { result, recording };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function compare(templates, seed, settings) {
  const job = {
    id: String(seed), cohort: "league", pair: templates.join("/"),
    templates, seed, coaches: ["planner", "planner"], ...settings,
  };
  const expected = await study(job, "typescript");
  const actual = await study(job, "rust");
  assert.ok(expected.result.completed);
  for (const [key, value] of Object.entries(expected.result)) assert.deepEqual(actual.result[key], value);
  assert.deepEqual(actual, expected);
  process.stdout.write(`${job.pair} matched all observations and ${actual.result.commands} commands\n`);
}

await compare(["human-ogre-reroll-roster", "orc-reroll-roster"], 17, {});
await compare(["vampire-3-1-roster", "ogre-ogre-reroll"], 21, {
  persistentInjuries: true, inducements: true, receivingSide: 0,
});
