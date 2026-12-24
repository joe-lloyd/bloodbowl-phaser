import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { parseWeightFile } from "../../src/simulation/ai/weights";
import { candidateStore } from "../../training/server/candidates";
import type { Job } from "../../training/server/jobs";
import { trainingStore } from "../../training/server/training";

const PLUS_WINS = Array.from({ length: 50 }, (_, unit) =>
  JSON.stringify({ unit, points: [1, unit % 2, 1, 0.5], excluded: false })
).join("\n");
const GAIN = { value: 0.01, low: 0.002, high: 0.018 };
const STUDY = { kind: "lab", stage: "study", gameType: "sevens", games: 4032, pooled: GAIN, rosters: [] };
const FINISHED = {
  "pairs.jsonl": PLUS_WINS,
  "result.json": JSON.stringify(STUDY),
  "guard.json": "[]",
  exit: "0",
};

const now = () => new Date("2026-12-24T12:00:00Z");

function sevensIn(file = "") {
  const text = readFileSync(file, "utf8");
  return parseWeightFile(parseJson(text, z.unknown())).gameTypes.sevens;
}

it("confirms each step against the weights its round started from", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "loop-"));
  const candidates = candidateStore({ dir, now });
  const jobs: Job["env"][] = [];
  const launch = (folder: string, { env }: Job) => {
    for (const [name, text] of Object.entries(FINISHED)) writeFileSync(path.join(folder, name), text);
    jobs.push(env);
    return 1;
  };
  const processes = { launch, alive: () => false, stop: () => undefined };
  const training = trainingStore({
    dir: path.join(dir, "training"),
    fleet: "fleet.sh",
    candidates,
    processes,
    busy: () => Promise.resolve(null),
    now,
  });
  const layers = { weights: {}, gameTypes: { sevens: { advance: 9 } } };
  const { id } = candidates.save({ name: "Start", note: "", layers });

  training.start({ gameType: "sevens", rounds: 2, games: 200, from: id });
  for (let i = 0; i < 6; i++) await training.tick();

  const [first, second] = jobs
    .filter((env) => "BB7_WEIGHTS" in env)
    .map((env) => ({ step: sevensIn(env["BB7_WEIGHTS"]), against: sevensIn(env["BB7_BASELINE_WEIGHTS"]) }));
  expect(training.get().state).toBe("finished");
  expect(first?.against).toEqual({ advance: 9 });
  expect(second?.against).toEqual(first?.step);
  expect(second?.step).not.toEqual(first?.step);
});
