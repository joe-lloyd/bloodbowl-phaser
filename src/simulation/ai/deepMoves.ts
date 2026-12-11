import { PlayerStatus } from "../../types/Player";
import { rushAllowance } from "../../game/skills/movement";
import { withDriveModifiers } from "../../game/kickoff/driveEffects";
import { type Board, type FieldPlayer as Player } from "./board";
import { type Chance, type RollTarget, chainWith, rerollsFor } from "./chance";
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
  odds: readonly (readonly Chance[])[];
}

export interface Leg {
  squares: number;
  dodges: 0 | 1;
}

export function moverOf(board: Board, player: Player): Mover {
  const fielded = withDriveModifiers(player, board.gs.getState());
  const rushes = rushAllowance(fielded);
  const rerolls = rerollsFor({ player, teamReroll: false });
  const rush: RollTarget = { kind: "rush", target: rushTarget(board, player) };
  const dodge: RollTarget = { kind: "dodge", target: player.stats.AG };
  const odds = [0, 1].map((dodges) =>
    Array.from({ length: rushes + 1 }, (_, used) =>
      chainWith(
        [
          ...Array.from({ length: dodges }, () => dodge),
          ...Array.from({ length: used }, () => rush),
        ],
        rerolls
      )
    )
  );
  return { ma: fielded.stats.MA, rushes, odds };
}

export function legOdds(m: Mover, leg: Leg): Chance {
  const used = Math.max(0, leg.squares - m.ma);
  return used > m.rushes ? 0 : (m.odds[leg.dodges]?.[used] ?? 0);
}

const STAND_UP = 3;

export function markReach(board: Board, player: Player): number {
  const { status } = player;
  if (status !== PlayerStatus.ACTIVE && status !== PlayerStatus.PRONE)
    return -1;
  const m = moverOf(board, player);
  return m.ma + m.rushes - (status === PlayerStatus.PRONE ? STAND_UP : 0);
}
