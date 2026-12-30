import type { SimulationEvent, SimulationReport } from "../../../src/boundary/nativeSimulator";
import { asEventData } from "../../../src/boundary/rustHost";
import type { GameEventMap } from "../../../src/services/EventBus";
import type { DiceRollData } from "../../../src/boundary/diceRoll";
import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type { BlockRollData } from "../../../src/services/BlockResolutionService";
import { GameEventNames } from "../../../src/types/events";
import type { Player } from "../../../src/types/Player";
import { SkillType, hasSkill } from "../../../src/types/Skills";
import { type Roll, type Scene, type Side, readScene } from "./scene";

const INJURY_THRESHOLDS = [8, 10] as const;
const QUESTIONS = new Set(["state", "legal-actions", "offer-inducements"]);
const TWO_D6 = Array.from({ length: 36 }, (_, index) => Math.floor(index / 6) + (index % 6) + 2);

const skillCheckChance = (target: number, modifier: number) =>
  (1 + [2, 3, 4, 5].filter((roll) => Math.min(6, roll + modifier) >= target).length) / 6;

const twoDiceChance = (atLeast: number) => TWO_D6.filter((total) => total >= atLeast).length / 36;

export const rollName = (rollType: string) => rollType.replace(/\s*\(.*|:.*/, "");

const players = (game: HeadlessGame) => [...game.ctx.teams[0].players, ...game.ctx.teams[1].players];

function playerOf(game: HeadlessGame, rollType: string): Player | undefined {
  const name = /\(([^()]*)\)$/.exec(rollType)?.[1];
  const named = players(game).filter((p) => p.playerName === name);
  return named.length === 1 ? named[0] : undefined;
}

function sideOfTeam(game: HeadlessGame, teamId: string | undefined): Side | null {
  if (teamId === game.ctx.teams[0].id) return 0;
  return teamId === game.ctx.teams[1].id ? 1 : null;
}

export const sideOf = (game: HeadlessGame, { teamId, rollType }: DiceRollData): Side | null =>
  sideOfTeam(game, teamId ?? playerOf(game, rollType)?.teamId);

function skillCheck({ context }: DiceRollData): number | null {
  const target = context?.["target"];
  const modifier = context?.["modifier"];
  return typeof target === "number" && typeof modifier === "number"
    ? skillCheckChance(target, modifier)
    : null;
}

interface BlockFaces {
  down: readonly string[];
  fall: readonly string[];
}

function blockFaces(attacker: Player, defender: Player): BlockFaces {
  const blocks = hasSkill(attacker.skills, SkillType.BLOCK);
  const stumbles = !hasSkill(defender.skills, SkillType.DODGE) || hasSkill(attacker.skills, SkillType.TACKLE);
  const bothDown = blocks && !hasSkill(defender.skills, SkillType.BLOCK);
  return {
    down: ["pow", ...(stumbles ? ["pow-dodge"] : []), ...(bothDown ? ["both-down"] : [])],
    fall: ["skull", ...(blocks ? [] : ["both-down"])],
  };
}

interface Pick {
  faces: readonly string[];
  wanted: readonly string[];
  any: boolean;
}

function picked({ faces, wanted, any }: Pick) {
  const share = wanted.length / 6;
  const hits = faces.filter((face) => wanted.includes(face)).length;
  return any
    ? { chance: 1 - (1 - share) ** faces.length, success: hits > 0 }
    : { chance: share ** faces.length, success: hits === faces.length };
}

function blockRolls(game: HeadlessGame, data: BlockRollData, faces: readonly string[]): Roll[] {
  const attacker = players(game).find((p) => p.id === data.attackerId);
  const defender = players(game).find((p) => p.id === data.defenderId);
  const side = sideOfTeam(game, attacker?.teamId);
  if (!attacker || !defender || side === null) return [];
  const { down, fall } = blockFaces(attacker, defender);
  const ours = data.isAttackerChoice;
  return [
    { side, roll: "Knockdown", player: defender, ...picked({ faces, wanted: down, any: ours }) },
    { side, roll: "Fall", player: attacker, ...picked({ faces, wanted: fall, any: !ours }) },
  ];
}

interface Thrown {
  side: Side;
  data: DiceRollData;
}

function locate(roll: Roll, event: SimulationEvent | undefined): Roll {
  if (!event?.positions || !roll.player) return roll;
  const { id } = roll.player;
  const gridPosition = event.positions[id];
  return { ...roll, player: gridPosition ? { id, gridPosition } : { id } };
}

function readNative(report: SimulationReport, start: (scene: Scene) => void, hear: (event: SimulationEvent) => void) {
  const steps = report.decisions.flatMap((decision) => decision.steps);
  for (const step of steps) {
    if (!step.scene) continue;
    const { carrier } = step.scene;
    start({ ...step.scene, carrier: carrier === null ? undefined : { id: carrier } });
    for (const event of step.events) hear(event);
  }
}

export function watchRolls(game: HeadlessGame, book: (scene: Scene, roll: Roll) => void, onFaces?: (data: DiceRollData) => void) {
  let current: SimulationEvent | undefined;
  let scene = readScene(game);
  let armour: Thrown[] = [];
  let block: { scene: Scene; faces: string[] } | null = null;
  const add = (roll: Roll) => {
    book(scene, locate(roll, current));
  };

  const execute = game.execute.bind(game);
  game.execute = async (command) => {
    const type = typeof command === "object" && command !== null && "type" in command ? command.type : "";
    if (!QUESTIONS.has(String(type))) scene = readScene(game);
    return await execute(command);
  };

  const injury = ({ side, data }: Thrown) => {
    const player = playerOf(game, data.rollType);
    for (const atLeast of INJURY_THRESHOLDS)
      add({ side, roll: `Injury ${String(atLeast)}+`, chance: twoDiceChance(atLeast), success: data.total >= atLeast, player });
  };

  const dice = (data: DiceRollData) => {
    const side = sideOf(game, data);
    if (side === null) return;
    const chance = skillCheck(data);
    const roll = rollName(data.rollType);
    if (roll === "Block Roll") onFaces?.(data);
    if (chance !== null)
      add({ side, roll, chance, success: data.resultState === "success", player: playerOf(game, data.rollType) });
    else if (roll === "Block Roll") block ??= { scene, faces: [data.value].flat().map(String) };
    else if (roll.startsWith("Injury")) injury({ side, data });
    else if (/Armou?r/.test(roll)) armour.push({ side, data });
  };

  const blocked = (data: BlockRollData) => {
    if (block?.faces.length === data.numDice)
      for (const roll of blockRolls(game, data, block.faces)) book(block.scene, locate(roll, current));
    block = null;
  };

  const armorRoll = ({ rollType, armor }: GameEventMap[typeof GameEventNames.ArmorRolled]) => {
    const matched = armour.filter(({ data }) => data.rollType === rollType);
    armour = armour.filter(({ data }) => data.rollType !== rollType);
    for (const { side, data } of matched)
      add({ side, roll: rollName(rollType), chance: twoDiceChance(armor), success: data.total >= armor, player: playerOf(game, rollType) });
  };
  game.ctx.eventBus.on(GameEventNames.DiceRoll, dice);
  game.ctx.eventBus.on(GameEventNames.BlockDiceRolled, blocked);
  game.ctx.eventBus.on(GameEventNames.ArmorRolled, armorRoll);

  const hear = (event: SimulationEvent) => {
    const { name, data } = event;
    current = event;
    if (name === GameEventNames.DiceRoll) dice(asEventData(name, data));
    if (name === GameEventNames.BlockDiceRolled) blocked(asEventData(name, data));
    if (name === GameEventNames.ArmorRolled) armorRoll(asEventData(name, data));
    current = undefined;
  };

  return (report: SimulationReport) => {
    readNative(report, (next) => {
      scene = next;
    }, hear);
  };
}
