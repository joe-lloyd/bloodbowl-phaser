import { type BlockResultType } from "../../services/BlockResolutionService";
import { PRO_TARGET } from "../../game/skills";
import { type Candidate } from "../candidates";
import { d6 } from "./chance";
import { type PendingOf, best } from "./decisionPicks";
import { type BlockFaces, DIE_FACES } from "./wrestle";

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

function worthOf(types: readonly BlockResultType[], worth: DiceWorth): number {
  const { faces, gain, loss, attackerPicks } = worth;
  const kept = keptType(types, (type) => faces[type].rank, attackerPicks);
  if (kept === null) return 0;
  const face = faces[kept];
  return face.knockdown * gain - (face.attackerDown ? loss : 0);
}

export function proPick(
  worth: DiceWorth,
  pending: PendingOf<"block-dice">,
  candidates: readonly Candidate[]
): number | null {
  const types = pending.options.map((option) => option.type);
  const keep = worthOf(types, worth);
  const success = d6(PRO_TARGET);
  return best(candidates, (candidate) => {
    const command = candidate.commands[0];
    if (command.type !== "pro-reroll-block") return;
    const rerolled = DIE_FACES.map((face) =>
      worthOf(
        types.map((type, i) => (i === command.dieIndex ? face : type)),
        worth
      )
    );
    const mean = rerolled.reduce((sum, value) => sum + value, 0) / rerolled.length;
    const gain = success * (mean - keep);
    return gain > 0 ? gain : undefined;
  });
}
