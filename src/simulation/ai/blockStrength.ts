import { D6_CAP } from "../../game/skills/rules/DauntlessRule";
import { hasSkillInEffect } from "../../game/skills/skillInEffect";
import {
  BlockValidator,
  blockDiceForStrength,
} from "../../game/validators/BlockValidator";
import type { BlockAnalysis } from "../../types/Actions";
import { SkillType, hasSkill } from "../../types/Skills";
import {
  type BlockOdds,
  type Chance,
  blockOdds,
  d6,
  teamRerollWorks,
} from "./chance";
import { blockFaces, type BlockFaces, type Matchup } from "./wrestle";
import type { Board } from "./board";

const validator = new BlockValidator();

type Strength = Pick<BlockAnalysis, "attackerST" | "defenderST">;

interface Pool {
  chance: Chance;
  dice: number;
  attackerPicks: boolean;
}

function matchedStrength({ attacker, defender }: Matchup): Chance {
  const gap = defender.stats.ST - attacker.stats.ST;
  if (gap <= 0 || defender.stats.ST >= D6_CAP) return 0;
  return hasSkill(attacker.skills, SkillType.DAUNTLESS) ? d6(gap + 1) : 0;
}

export function blockPools(
  matchup: Matchup,
  strength: Strength,
  stage: "declared" | "relocated" = "declared"
): Pool[] {
  const { attacker, defender, blitz } = matchup;
  const horns = stage === "declared" && blitz && hasSkill(attacker.skills, SkillType.HORNS);
  const base = strength.attackerST + (horns ? 1 : 0);
  const matched = stage === "declared" ? matchedStrength(matchup) : 0;
  const cancelled =
    hasSkillInEffect(defender, SkillType.FOUL_APPEARANCE) &&
    !hasSkill(attacker.skills, SkillType.BALL_AND_CHAIN);
  const proceeds = cancelled ? d6(2) : 1;
  const roll = (st: number, chance: Chance): Pool => {
    const { diceCount, isUphill } = blockDiceForStrength(
      st,
      strength.defenderST
    );
    return {
      chance: proceeds * chance,
      dice: diceCount,
      attackerPicks: !isUphill,
    };
  };
  if (!matched) return [roll(base, 1)];
  return [
    roll(base, 1 - matched),
    roll(base + defender.stats.ST - attacker.stats.ST, matched),
  ];
}

export interface BlockRoll {
  pools: readonly Pool[];
  faces: BlockFaces;
  reroll: Chance;
}

export function expectedBlock(
  { pools, faces, reroll }: BlockRoll,
  odds = blockOdds
): BlockOdds {
  let strip = 0;
  let knockdown = 0;
  let attackerDown = 0;
  for (const { chance, dice, attackerPicks } of pools) {
    const result = odds({ dice, attackerPicks, faces, reroll });
    strip += chance * result.strip;
    knockdown += chance * result.knockdown;
    attackerDown += chance * result.attackerDown;
  }
  return { knockdown, strip, attackerDown };
}

export function projectedBlock(
  board: Board,
  matchup: Matchup,
  stage: "declared" | "relocated" = "declared"
): BlockOdds {
  const { attacker, defender } = matchup;
  const analysis = validator.analyzeBlock({
    attacker,
    defender,
    allPlayers: board.everyone,
    activeTeamId: attacker.teamId,
  });
  return expectedBlock({
    pools: blockPools(matchup, analysis, stage),
    reroll: board.gs.getRerollArbiter().teamRerollAvailable(attacker.teamId)
      ? teamRerollWorks(attacker)
      : 0,
    faces: blockFaces(board, matchup),
  });
}
