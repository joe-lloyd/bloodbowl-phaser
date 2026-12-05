import { canEdit } from "../../../game/rules/teamEditLegality";
import { isActiveTeam } from "../../../game/rules/teamLifecycle";
import { freeRosterNumber } from "../../../game/rules/playerSlots";
import type { Player } from "../../../types/Player";
import type { Team } from "../../../types/Team";

export interface Fired {
  player: Player;
  refund: number;
}

export type FireResult =
  | { kind: "fired"; team: Team; fired: Fired }
  | { kind: "refused"; reason: string }
  | { kind: "missing" };

export function fireFromTeam(team: Team, playerId: string): FireResult {
  const decision = canEdit(team, { type: "fire-player", playerId });
  if (!decision.allowed) return { kind: "refused", reason: decision.reason ?? "This player cannot be fired." };
  const player = team.players.find((p) => p.id === playerId);
  if (!player) return { kind: "missing" };
  const refund = isActiveTeam(team) ? 0 : Math.floor(player.cost);
  return {
    kind: "fired",
    team: { ...team, players: team.players.filter((p) => p.id !== playerId), treasury: team.treasury + refund },
    fired: { player, refund },
  };
}

export function rehire(team: Team, fired: Fired): Team {
  const taken = team.players.some((p) => p.number === fired.player.number);
  const number = taken ? freeRosterNumber(team) : fired.player.number;
  if (number === null) return team;
  return {
    ...team,
    players: [...team.players, { ...fired.player, number }],
    treasury: team.treasury - fired.refund,
  };
}
