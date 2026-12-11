import { InjuryType, type Player } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { apothecariesLeft } from "../../game/inducements/apothecary";
import { injuryTableFor } from "../../game/rules/injuryRules";
import {
  CasualtyGrade,
  InjuryBand,
  casualtyGrade,
  injuryBand,
} from "../../game/rules/injuryTables";
import { type InjuryTableId } from "../../game/variants/gameTypeRules";
import { type Board, carriesFor } from "./board";
import { memoOn } from "./boardMemo";
import { d6 } from "./chance";
import { HAND_OVER_WEIGHTS } from "./evaluationWeights";
import { resultStake } from "./latePlans";
import { NEXT_MATCH_HALVES, worthUnits } from "./squads";
import type { Context } from "./activationContext";

const D16_FACES = 16;
const PATCH_UP = 4;

interface Shares {
  hurt: number;
  carried: number;
}

function d16Carries(player: Player): number {
  const niggles = player.injuries.filter(
    (injury) => injury === InjuryType.NIGGLING_INJURY
  ).length;
  const decay = hasSkill(player.skills, SkillType.DECAY) ? 1 : 0;
  let carried = 0;
  for (let roll = 1; roll <= D16_FACES; roll++)
    if (casualtyGrade(roll + niggles + decay) !== CasualtyGrade.BADLY_HURT)
      carried++;
  return carried / D16_FACES;
}

function bandShares(band: InjuryBand, d16: number): Shares {
  switch (band) {
    case InjuryBand.STUNNED:
    case InjuryBand.KO:
    case InjuryBand.SERIOUS_KO:
      return { hurt: 0, carried: 0 };
    case InjuryBand.BADLY_HURT:
      return { hurt: 1, carried: 0 };
    case InjuryBand.SERIOUSLY_HURT:
    case InjuryBand.DEAD:
      return { hurt: 1, carried: 1 };
    case InjuryBand.CASUALTY_ROLL:
      return { hurt: 1, carried: d16 };
  }
}

function unpatched(board: Board, player: Player, table: InjuryTableId): number {
  if (apothecariesLeft(board.gs, player.teamId) === 0) return 1;
  return table === "standard" ? d16Carries(player) : 1 - d6(PATCH_UP);
}

function shareOf(board: Board, player: Player): number {
  if (!carriesFor(board, player.teamId)) return 0;
  const table = injuryTableFor(
    board.gs.getState(),
    board.gs.getTeam(player.teamId)
  );
  const kind = hasSkill(player.skills, SkillType.STUNTY) ? "stunty" : "standard";
  const d16 = d16Carries(player);
  const total: Shares = { hurt: 0, carried: 0 };
  for (let a = 1; a <= 6; a++)
    for (let b = 1; b <= 6; b++) {
      const shares = bandShares(injuryBand(table, kind, a + b), d16);
      total.hurt += shares.hurt;
      total.carried += shares.carried;
    }
  if (total.hurt === 0) return 0;
  return (total.carried / total.hurt) * unpatched(board, player, table);
}

const shares = memoOn<number>();

const carriedShare = (board: Board, player: Player): number =>
  shares(board, player.id, () => shareOf(board, player));

const nextMatchWorth = (c: Context, player: Player): number =>
  HAND_OVER_WEIGHTS.goneTheirs *
  NEXT_MATCH_HALVES *
  worthUnits(player) *
  c.w.touchdown;

export function carriedValue(
  c: Context,
  target: Player,
  hurt: number
): number {
  const share = carriedShare(c.board, target);
  if (share === 0) return 0;
  return (1 - resultStake(c.board)) * hurt * share * nextMatchWorth(c, target);
}
