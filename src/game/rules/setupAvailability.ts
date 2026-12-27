import type { GameState } from "../../types/GameState";
import { type Player, PlayerStatus } from "../../types/Player";
import { type Team, isPendingRecruit } from "../../types/Team";
import { isConfinedToReserves } from "../kickoff/driveEffects";

const UNAVAILABLE_STATUSES: ReadonlySet<PlayerStatus> = new Set([
  PlayerStatus.KO,
  PlayerStatus.INJURED,
  PlayerStatus.DEAD,
  PlayerStatus.REMOVED,
]);

export function canBeSetUp(
  player: Player,
  team: Team | undefined,
  state: GameState
): boolean {
  if (team && isPendingRecruit(team, player.id)) return false;
  return (
    !UNAVAILABLE_STATUSES.has(player.status) &&
    !isConfinedToReserves(player, state)
  );
}
