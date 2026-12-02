import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type { DiceRollData } from "../../../src/boundary/diceRoll";
import { GameEventNames } from "../../../src/types/events";

type Side = 0 | 1;

export interface LuckTally {
  side: Side;
  roll: string;
  rolls: number;
  chance: number;
  successes: number;
}

interface Booked {
  side: Side;
  roll: string;
}

interface PendingArmour {
  side: Side;
  rollType: string;
  total: number;
}

const BLOCK_FACES: Record<string, readonly string[]> = {
  "Block knock": ["pow", "pow-dodge"],
  "Block skull": ["skull"],
  "Block both down": ["both-down"],
};
const INJURY_THRESHOLDS = [8, 10] as const;
const TWO_D6 = Array.from(
  { length: 36 },
  (_, index) => Math.floor(index / 6) + (index % 6) + 2
);

const skillCheckChance = (target: number, modifier: number) =>
  (1 + [2, 3, 4, 5].filter((roll) => Math.min(6, roll + modifier) >= target).length) / 6;

const twoDiceChance = (atLeast: number) =>
  TWO_D6.filter((total) => total >= atLeast).length / 36;

const rollName = (rollType: string) => rollType.replace(/\s*\(.*|:.*/, "");

function sideOf(game: HeadlessGame, data: DiceRollData): Side | null {
  const teams = [game.ctx.teams[0], game.ctx.teams[1]];
  if (data.teamId !== undefined) {
    const index = teams.findIndex((team) => team.id === data.teamId);
    return index === 0 || index === 1 ? index : null;
  }
  const name = /\(([^()]*)\)$/.exec(data.rollType)?.[1];
  const owners = teams.flatMap((team, index) =>
    team.players.some((p) => p.playerName === name) ? [index] : []
  );
  const [only] = owners;
  return owners.length === 1 && (only === 0 || only === 1) ? only : null;
}

function skillCheck(data: DiceRollData) {
  const target = data.context?.["target"];
  const modifier = data.context?.["modifier"];
  return typeof target === "number" && typeof modifier === "number"
    ? skillCheckChance(target, modifier)
    : null;
}

export function createLuckLedger(game: HeadlessGame) {
  const tallies = new Map<string, LuckTally>();
  let pending: PendingArmour[] = [];
  const add = ({ side, roll }: Booked, outcome: { rolls: number; chance: number; successes: number }) => {
    const key = `${String(side)}|${roll}`;
    const tally = tallies.get(key) ?? { side, roll, rolls: 0, chance: 0, successes: 0 };
    tally.rolls += outcome.rolls;
    tally.chance += outcome.chance;
    tally.successes += outcome.successes;
    tallies.set(key, tally);
  };
  const single = (booked: Booked, chance: number, success: boolean) => {
    add(booked, { rolls: 1, chance, successes: success ? 1 : 0 });
  };

  const blockDice = (side: Side, faces: readonly unknown[]) => {
    for (const [roll, kinds] of Object.entries(BLOCK_FACES))
      add({ side, roll }, {
        rolls: faces.length,
        chance: (faces.length * kinds.length) / 6,
        successes: faces.filter((face) => kinds.some((kind) => kind === face)).length,
      });
  };

  game.ctx.eventBus.on(GameEventNames.DiceRoll, (data) => {
    const side = sideOf(game, data);
    if (side === null) return;
    const chance = skillCheck(data);
    const name = rollName(data.rollType);
    if (chance !== null) single({ side, roll: name }, chance, data.resultState === "success");
    else if (name === "Block Roll" && Array.isArray(data.value)) blockDice(side, data.value);
    else if (name.startsWith("Injury"))
      for (const atLeast of INJURY_THRESHOLDS)
        single({ side, roll: `Injury ${String(atLeast)}+` }, twoDiceChance(atLeast), data.total >= atLeast);
    else if (/Armou?r/.test(name)) pending.push({ side, rollType: data.rollType, total: data.total });
  });

  game.ctx.eventBus.on(GameEventNames.ArmorRolled, ({ rollType, armor }) => {
    const matched = pending.filter((p) => p.rollType === rollType);
    pending = pending.filter((p) => p.rollType !== rollType);
    for (const roll of matched)
      single({ side: roll.side, roll: rollName(rollType) }, twoDiceChance(armor), roll.total >= armor);
  });

  return { snapshot: () => [...tallies.values()] };
}
