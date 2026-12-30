import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { canonical } from "../../src/headless/checksum";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { MatchSave } from "../../src/headless/serialization";
import type { HarvestedStep } from "./harvestSetup";
import { loadDice, type Roll } from "./loadedDice";
import { matchSaveOf, Recorder } from "./recorder";

export type Dice = "as played" | number;

const boardOf = (save: unknown): string => canonical({ ...(save as object), savedAt: 0, rng: null, matchStats: null });

function rollsAhead(steps: readonly HarvestedStep[], from: number): Roll[] {
  const next = steps.findIndex((step, index) => index > from && !step.suspended);
  return steps.slice(from, next === -1 ? undefined : next).flatMap(({ rolls }) => rolls);
}

async function playStep(recorder: Recorder, steps: readonly HarvestedStep[], [index, dice]: [number, Dice]): Promise<void> {
  const step = steps[index];
  if (!step) return;
  const { save } = step;
  if (save !== undefined && boardOf(save) !== boardOf(matchSaveOf(recorder.game))) await recorder.record({ do: "load", c: save });
  if (dice === "as played" && !recorder.game.isSuspended()) {
    const currentSeed = loadDice(recorder.game, rollsAhead(steps, index));
    if (currentSeed !== null) await recorder.record({ do: "dice", c: { currentSeed } });
  }
  await recorder.record({ c: step.c });
}

function reseeded(save: MatchSave, dice: Dice): MatchSave {
  return dice === "as played" ? save : { ...save, rng: { version: 1, initialSeed: dice, currentSeed: dice } };
}

export async function recordHarvested(file: string, out: string, dice: Dice): Promise<number> {
  const steps = JSON.parse(gunzipSync(fs.readFileSync(file)).toString()) as HarvestedStep[];
  const save = steps[0]?.save as MatchSave | undefined;
  if (!save) return 0;
  const game = new HeadlessGame({ matchSave: reseeded(save, dice), lazySnapshots: true });
  const recorder = new Recorder(game, undefined, false);
  for (const index of steps.keys()) await playStep(recorder, steps, [index, dice]);
  const variant = dice === "as played" ? "played" : String(dice);
  recorder.write(path.join(out, `${path.basename(file, ".json.gz")}-${variant}.jsonl.gz`));
  return steps.length;
}
