import { PlayerStatus } from "../../../types/Player";
import type { IGameService } from "../../../services/interfaces/IGameService";
import { getActiveOnlineMatch } from "../../../network/OnlineMatch";
import { FORCED_CHOICE_MS } from "../../presentation/forcedChoice";

type Touchbacks = Pick<
  IGameService,
  "getTeam" | "isTouchbackPending" | "awardTouchback"
>;

export function takeOnlyTouchback(game: Touchbacks, teamId: string): void {
  const standing =
    game
      .getTeam(teamId)
      ?.players.filter(
        (player) => player.gridPosition && player.status === PlayerStatus.ACTIVE
      ) ?? [];
  const [only, ...others] = standing;
  if (!only || others.length > 0) return;
  setTimeout(() => {
    if (!game.isTouchbackPending()) return;
    if (getActiveOnlineMatch()?.mayAct() === false) return;
    game.awardTouchback(only.id);
  }, FORCED_CHOICE_MS);
}
