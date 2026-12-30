import path from "node:path";
import { z } from "zod";
import { parseMatchSave } from "../../src/boundary/matchSave";
import { canonical } from "../../src/headless/checksum";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { MatchSave } from "../../src/headless/serialization";
import { getMatchInducements } from "../../src/game/inducements/matchInducements";
import { getDriveEffects } from "../../src/game/kickoff/driveEffects";
import type { HarvestedStep } from "./harvestSetup";
import { validateShape } from "../../src/headless/commandShape";
import { isOnPitch } from "../../src/game/rules/pitchSquares";
import { SKILL_DEFINITIONS, type Skill } from "../../src/types/Skills";
import { loadDice, type Roll } from "./loadedDice";
import { loaded, matchSaveOf, Recorder } from "./recorder";

type Dice = "as played" | number;

function withoutEmptyConditions(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((child) => withoutEmptyConditions(child));
  if (value === null || typeof value !== "object") return value;
  const record = z.record(z.string(), z.unknown()).parse(value);
  return Object.fromEntries(
    Object.entries(record).flatMap(([key, child]) =>
      key === "conditions" && Array.isArray(child) && child.length === 0
        ? []
        : [[key, withoutEmptyConditions(child)]]
    )
  );
}

function boardOf(save: MatchSave): string {
  return canonical(withoutEmptyConditions({ ...save, savedAt: 0, rng: null, matchStats: null }));
}

function rollsAhead(steps: readonly HarvestedStep[], from: number): Roll[] {
  const next = steps.findIndex((step, index) => index > from && !step.suspended);
  return steps.slice(from, next === -1 ? undefined : next).flatMap(({ rolls }) => rolls);
}

const LEGACY_ACTION = "standUp";

function readable(command: unknown, teams: unknown): boolean {
  const known = new Set<unknown>();
  JSON.stringify(teams, (key, value: unknown) => {
    if (key === "id") known.add(value);
    return value;
  });
  let isReadable = validateShape(command) === null;
  JSON.stringify(command, (key, value: unknown) => {
    const isStranger = typeof value === "string" && /^(playerId|targetId|against|teamId)$/.test(key) && !known.has(value);
    if (
      isStranger ||
      value === LEGACY_ACTION ||
      (typeof value === "number" && (!Number.isFinite(value) || Math.trunc(value) !== value))
    )
      isReadable = false;
    return value;
  });
  return isReadable;
}

type Placed = MatchSave["snapshot"]["teams"][number]["players"][number];
interface StepPlayback {
  recorder: Recorder;
  steps: readonly HarvestedStep[];
  index: number;
  dice: Dice;
}

const isOnBoard = ({ position }: Placed) => !position || isOnPitch(position);
const isBookSkill = ({ type, description }: Skill) => description === SKILL_DEFINITIONS[type].description;

function isRealMatch({ snapshot, teams }: MatchSave): boolean {
  const rules = snapshot.turnUsage?.turn;
  return (
    (rules === undefined || rules.includes(":")) &&
    snapshot.teams.every(({ players }) => players.every((player) => isOnBoard(player))) &&
    teams.every(({ players }) => players.every(({ skills }) => skills.every((skill) => isBookSkill(skill))))
  );
}

async function loadSave(recorder: Recorder, save: MatchSave | undefined): Promise<boolean> {
  if (save === undefined) return true;
  if (!isRealMatch(save)) return false;
  if (boardOf(save) !== boardOf(parseMatchSave(matchSaveOf(recorder.game))))
    await recorder.record({ do: "load", c: save });
  return true;
}

async function restoreDice({ recorder, steps, index, dice }: StepPlayback): Promise<void> {
  if (dice !== "as played" || recorder.game.isSuspended()) return;
  const currentSeed = loadDice(recorder.game, rollsAhead(steps, index));
  if (currentSeed !== null) await recorder.record({ do: "dice", c: { currentSeed } });
}

async function playStep({ recorder, steps, index, dice }: StepPlayback): Promise<void> {
  const step = steps[index];
  if (!step) return;
  const save = step.save === undefined ? undefined : reseeded(parseMatchSave(step.save), dice);
  if (!(await loadSave(recorder, save))) return;
  await restoreDice({ recorder, steps, index, dice });
  if (readable(step.c, recorder.game.ctx.teams)) await recorder.record({ c: step.c });
}

function reseeded(save: MatchSave, dice: Dice): MatchSave {
  const rng = dice === "as played" ? save.rng : { version: 1 as const, initialSeed: dice, currentSeed: dice };
  const game = loaded({ ...save, rng });
  const state = game.ctx.gameService.getState();
  getMatchInducements(state);
  getDriveEffects(state);
  return parseMatchSave(matchSaveOf(game));
}

interface Harvested {
  name: string;
  steps: HarvestedStep[];
}

export async function recordHarvested({ name, steps }: Harvested, out: string, dice: Dice): Promise<number> {
  const firstStep = steps[0];
  if (!firstStep?.save) return 0;
  const save = parseMatchSave(firstStep.save);
  const first = reseeded(save, dice);
  if (!isRealMatch(first)) return 0;
  const game = new HeadlessGame({ matchSave: first, lazySnapshots: true });
  const recorder = new Recorder(game, undefined, false);
  for (const index of steps.keys()) await playStep({ recorder, steps, index, dice });
  const variant = dice === "as played" ? "played" : String(dice);
  recorder.write(path.join(out, `${name}-${variant}.jsonl.gz`));
  return steps.length;
}
