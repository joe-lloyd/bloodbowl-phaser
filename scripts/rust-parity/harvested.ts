import path from "node:path";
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

export type Dice = "as played" | number;

const withoutEmptyConditions = (key: string, value: unknown): unknown =>
  key === "conditions" && Array.isArray(value) && value.length === 0 ? undefined : value;

const boardOf = (save: unknown): string =>
  canonical(JSON.parse(JSON.stringify({ ...(save as object), savedAt: 0, rng: null, matchStats: null }, withoutEmptyConditions)));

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
    if (isStranger || value === LEGACY_ACTION || (typeof value === "number" && !Number.isInteger(value))) isReadable = false;
    return value;
  });
  return isReadable;
}

type Placed = MatchSave["snapshot"]["teams"][number]["players"][number];

function isRealMatch({ snapshot, teams }: MatchSave): boolean {
  const rules = snapshot.turnUsage?.turn;
  const isOnBoard = ({ position }: Placed) => !position || isOnPitch(position);
  const isBookSkill = ({ type, description }: Skill) => description === SKILL_DEFINITIONS[type].description;
  return (
    (rules === undefined || rules.includes(":")) &&
    snapshot.teams.every(({ players }) => players.every(isOnBoard)) &&
    teams.every(({ players }) => players.every(({ skills }) => skills.every(isBookSkill)))
  );
}

async function playStep(recorder: Recorder, steps: readonly HarvestedStep[], [index, dice]: [number, Dice]): Promise<void> {
  const step = steps[index];
  if (!step) return;
  const save = step.save === undefined ? undefined : reseeded(step.save as MatchSave, dice);
  if (save !== undefined && !isRealMatch(save)) return;
  if (save !== undefined && boardOf(save) !== boardOf(matchSaveOf(recorder.game)))
    await recorder.record({ do: "load", c: save });
  if (dice === "as played" && !recorder.game.isSuspended()) {
    const currentSeed = loadDice(recorder.game, rollsAhead(steps, index));
    if (currentSeed !== null) await recorder.record({ do: "dice", c: { currentSeed } });
  }
  if (readable(step.c, recorder.game.ctx.teams)) await recorder.record({ c: step.c });
}

function reseeded(save: MatchSave, dice: Dice): MatchSave {
  const rng = dice === "as played" ? save.rng : { version: 1 as const, initialSeed: dice, currentSeed: dice };
  const game = loaded({ ...save, rng });
  const state = game.ctx.gameService.getState();
  getMatchInducements(state);
  getDriveEffects(state);
  return matchSaveOf(game) as MatchSave;
}

export interface Harvested {
  name: string;
  steps: HarvestedStep[];
}

export async function recordHarvested({ name, steps }: Harvested, out: string, dice: Dice): Promise<number> {
  const save = steps[0]?.save as MatchSave | undefined;
  if (!save) return 0;
  const first = reseeded(save, dice);
  if (!isRealMatch(first)) return 0;
  const game = new HeadlessGame({ matchSave: first, lazySnapshots: true });
  const recorder = new Recorder(game, undefined, false);
  for (const index of steps.keys()) await playStep(recorder, steps, [index, dice]);
  const variant = dice === "as played" ? "played" : String(dice);
  recorder.write(path.join(out, `${name}-${variant}.jsonl.gz`));
  return steps.length;
}
