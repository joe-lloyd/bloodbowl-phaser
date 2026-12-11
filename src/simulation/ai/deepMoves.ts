import { PlayerStatus } from "../../types/Player";
import { rushAllowance } from "../../game/skills/movement";
import { withDriveModifiers } from "../../game/kickoff/driveEffects";
import { type Board, type FieldPlayer as Player } from "./board";
import { type Chance, d6, withReroll } from "./chance";
import { SkillType, hasSkill } from "../../types/Skills";
import { rushTarget } from "./routeRules";

export type Timing = "after-their-turn" | "now";

export interface Side {
  board: Board;
  team: string;
  own: readonly Player[];
  rivals: Player[];
  carrier: Player;
  helpers: readonly Player[];
  timing: Timing;
  mark: number;
}

export interface Mover {
  ma: number;
  rushes: number;
  dodge: Chance;
  rush: Chance;
  sureFeet: boolean;
}

export interface Leg {
  squares: number;
  dodges: 0 | 1;
}

export function moverOf(board: Board, player: Player): Mover {
  const fielded = withDriveModifiers(player, board.gs.getState());
  const dodge = d6(player.stats.AG);
  return {
    ma: fielded.stats.MA,
    rushes: rushAllowance(fielded),
    dodge: hasSkill(player.skills, SkillType.DODGE) ? withReroll(dodge) : dodge,
    rush: d6(rushTarget(board, player)),
    sureFeet: hasSkill(player.skills, SkillType.SURE_FEET),
  };
}

export function legOdds(m: Mover, leg: Leg): Chance {
  const used = Math.max(0, leg.squares - m.ma);
  if (used > m.rushes) return 0;
  const rushes = m.rush ** used * (m.sureFeet ? 1 + used * (1 - m.rush) : 1);
  return rushes * (leg.dodges === 1 ? m.dodge : 1);
}

const STAND_UP = 3;

export function riseCost(player: Player): number | null {
  if (player.status === PlayerStatus.ACTIVE) return 0;
  return player.status === PlayerStatus.PRONE ? STAND_UP : null;
}
