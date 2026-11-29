import { type BlockResultType } from "../../services/BlockResolutionService";
import { PRO_TARGET } from "../../game/skills";
import { type Candidate } from "../candidates";
import { type BlockOdds, type Chance, d6 } from "./chance";
import { type PendingOf, best } from "./decisionPicks";
import { type BlockFaces, DIE_FACES, pickedFaceOdds } from "./wrestle";

export function keptType(
  types: readonly BlockResultType[],
  rank: (type: BlockResultType) => number,
  attackerPicks: boolean
): BlockResultType | null {
  let kept: BlockResultType | null = null;
  for (const type of types) {
    const better = attackerPicks
      ? kept === null || rank(type) > rank(kept)
      : kept === null || rank(type) < rank(kept);
    if (better) kept = type;
  }
  return kept;
}

export interface DiceWorth {
  faces: BlockFaces;
  gain: number;
  loss: number;
  attackerPicks: boolean;
}

const keptOf = (types: readonly BlockResultType[], worth: DiceWorth) =>
  keptType(types, (type) => worth.faces[type].rank, worth.attackerPicks);

function worthOf(types: readonly BlockResultType[], worth: DiceWorth): number {
  const kept = keptOf(types, worth);
  if (kept === null) return 0;
  const face = worth.faces[kept];
  return face.knockdown * worth.gain - (face.attackerDown ? worth.loss : 0);
}

const rerolled = (types: readonly BlockResultType[], index: number) =>
  DIE_FACES.map((face) => types.map((type, i) => (i === index ? face : type)));

function rerolledWorth(
  types: readonly BlockResultType[],
  index: number,
  worth: DiceWorth
): number {
  const values = rerolled(types, index).map((dice) => worthOf(dice, worth));
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

const brawled = (types: readonly BlockResultType[]) =>
  types.indexOf("both-down");

function brawlerGain(types: readonly BlockResultType[], worth: DiceWorth): number {
  const index = brawled(types);
  return index === -1 ? 0 : rerolledWorth(types, index, worth) - worthOf(types, worth);
}

function rerollGain(
  command: Candidate["commands"][0],
  types: readonly BlockResultType[],
  worth: DiceWorth
): number | undefined {
  if (command.type === "brawler-reroll-block") return brawlerGain(types, worth);
  if (command.type !== "pro-reroll-block") return undefined;
  const mean = rerolledWorth(types, command.dieIndex, worth);
  return d6(PRO_TARGET) * (mean - worthOf(types, worth));
}

export function proPick(
  worth: DiceWorth,
  pending: PendingOf<"block-dice">,
  candidates: readonly Candidate[]
): number | null {
  const types = pending.options.map((option) => option.type);
  return best(candidates, (candidate) => {
    const gain = rerollGain(candidate.commands[0], types, worth);
    return gain !== undefined && gain > 0 ? gain : undefined;
  });
}

function brawls(types: readonly BlockResultType[], worth: DiceWorth): boolean {
  const kept = keptOf(types, worth);
  const falls = kept !== null && worth.faces[kept].attackerDown;
  return falls || brawlerGain(types, worth) > 0;
}

const outcomesByDice = new Map<number, BlockResultType[][]>();

function diceOutcomes(dice: number): BlockResultType[][] {
  const known = outcomesByDice.get(dice);
  if (known) return known;
  let outcomes: BlockResultType[][] = [[]];
  for (let i = 0; i < dice; i++)
    outcomes = outcomes.flatMap((rolled) => DIE_FACES.map((face) => [...rolled, face]));
  outcomesByDice.set(dice, outcomes);
  return outcomes;
}

interface BrawlerOddsArgs {
  worth: DiceWorth;
  dice: number;

  reroll: Chance;
}

export function brawlerBlockOdds({ worth, dice, reroll }: BrawlerOddsArgs): BlockOdds {
  const fresh = pickedFaceOdds(worth.faces, dice, worth.attackerPicks);
  const outcomes = diceOutcomes(Math.max(1, dice));
  const odds = { knockdown: 0, attackerDown: 0 };
  const add = (types: readonly BlockResultType[], weight: number, open: Chance) => {
    const kept = keptOf(types, worth);
    if (kept === null) return;
    const face = worth.faces[kept];
    const again = face.attackerDown ? open : 0;
    odds.knockdown += weight * (again * fresh.knockdown + (1 - again) * face.knockdown);
    odds.attackerDown +=
      weight * (again * fresh.attackerDown + (face.attackerDown ? 1 - again : 0));
  };
  const weight = 1 / outcomes.length;
  for (const types of outcomes) {
    const index = brawled(types);
    if (index === -1 || !brawls(types, worth)) add(types, weight, reroll);
    else
      for (const dice of rerolled(types, index))
        add(dice, weight / DIE_FACES.length, 0);
  }
  return odds;
}
