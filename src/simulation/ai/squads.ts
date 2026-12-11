import { knockoutRecoveryTarget } from "../../game/rules/injuryTables";
import { activeRules } from "../../game/variants/activeMatch";
import { InjuryType, type Player, PlayerStatus } from "../../types/Player";
import { type Team, playerValue } from "../../types/Team";
import { d6 } from "./chance";

const WORTH_UNIT = 100_000;

export const NEXT_MATCH_HALVES = 2;

export interface Clock {
  thisHalf: number;
  nextHalf: number;
  nextMatch: number;
}

export const worthUnits = (player: Player): number =>
  playerValue(player) / WORTH_UNIT;

const carriesOver = (player: Player): boolean =>
  player.injuries.includes(InjuryType.MISS_NEXT_GAME) ||
  player.injuries.includes(InjuryType.DEAD);

function halvesMissed(
  player: Player,
  serious: readonly string[],
  clock: Clock
): number {
  switch (player.status) {
    case PlayerStatus.KO: {
      const table = activeRules().injuryTables.short;
      const back = d6(
        knockoutRecoveryTarget(table, serious.includes(player.id))
      );
      return clock.thisHalf + clock.nextHalf * (1 - back);
    }
    case PlayerStatus.INJURED:
    case PlayerStatus.DEAD:
      return (
        clock.thisHalf +
        clock.nextHalf +
        (carriesOver(player) ? clock.nextMatch : 0)
      );
    case PlayerStatus.REMOVED:
      return clock.thisHalf + clock.nextHalf;
    case PlayerStatus.ACTIVE:
    case PlayerStatus.PRONE:
    case PlayerStatus.STUNNED:
    case PlayerStatus.RESERVE:
      return 0;
  }
}

export function goneWorth(
  team: Team,
  serious: readonly string[],
  clock: Clock
): number {
  return team.players.reduce(
    (sum, player) =>
      sum + worthUnits(player) * halvesMissed(player, serious, clock),
    0
  );
}
