import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";
import { walkCareer } from "./career";
import { encodeOutcome, type Outcome, readOutcome, summarise } from "./report";

const run = promisify(execFile);
const script = fileURLToPath(import.meta.url);
const folder = "sim-results/careers";
const logLimit = 512 * 1024 * 1024;

const { values } = parseArgs({ options: {
  careers: { type: "string", default: "4" },
  seed: { type: "string", default: "1" },
  seasons: { type: "string", default: "1" },
  workers: { type: "string", default: "4" },
  only: { type: "string" },
} });

async function inOwnProcess(seed: number): Promise<Outcome> {
  const { stdout } = await run(process.execPath, [...process.execArgv, script, "--only", String(seed), "--seasons", values.seasons], { maxBuffer: logLimit });
  const outcome = readOutcome(stdout);
  if (!outcome) throw new Error("career " + String(seed) + " ended without a result");
  return outcome;
}

async function batch() {
  const first = Number(values.seed);
  const seeds = Array.from({ length: Number(values.careers) }, (_, i) => first + i);
  const outcomes: Outcome[] = [];
  mkdirSync(folder, { recursive: true });
  const work = async () => {
    for (let seed = seeds.shift(); seed !== undefined; seed = seeds.shift()) {
      const outcome = await inOwnProcess(seed);
      outcomes.push(outcome);
      writeFileSync(folder + "/career-" + String(seed) + ".txt", [...outcome.log, outcome.broke].join("\n"));
      console.log("Career " + String(seed) + " · " + outcome.hero + ", " + outcome.crew + " · " + (outcome.broke === "" ? "finished" : "stopped at " + outcome.stoppedAt));
    }
  };
  const workers = Math.min(Number(values.workers), availableParallelism());
  await Promise.all(Array.from({ length: workers }, work));
  outcomes.sort((a, b) => a.seed - b.seed);
  console.log("\n" + summarise(outcomes) + "\n\nEach career's story is in " + folder + "/.");
  process.exitCode = Number(outcomes.some(({ broke }) => broke !== ""));
}

if (values.only === undefined) await batch();
else {
  const { log } = console;
  console.log = () => undefined;
  const outcome = await walkCareer(Number(values.only), Number(values.seasons));
  log(encodeOutcome(outcome));
}
