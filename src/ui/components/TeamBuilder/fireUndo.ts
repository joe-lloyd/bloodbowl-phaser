import { canEdit } from "../../../game/rules/teamEditLegality";
import { isActiveTeam } from "../../../game/rules/teamLifecycle";
import { addDeparture } from "../../../game/rules/departures";
import type { Player } from "../../../types/Player";
import type { Team } from "../../../types/Team";

export interface Fired {
  player: Player;
  refund: number;
  before: Team;
  after: Team;
}

export type FireResult =
  | { kind: "fired"; fired: Fired }
  | { kind: "refused"; reason: string }
  | { kind: "missing" };

export function fireFromTeam(team: Team, playerId: string, now = Date.now()): FireResult {
  const decision = canEdit(team, { type: "fire-player", playerId });
  if (!decision.allowed) return { kind: "refused", reason: decision.reason ?? "This player cannot be fired." };
  const player = team.players.find((p) => p.id === playerId);
  if (!player) return { kind: "missing" };
  const active = isActiveTeam(team);
  const refund = active ? 0 : Math.floor(player.cost);
  const after: Team = {
    ...team,
    players: team.players.filter((p) => p.id !== playerId),
    treasury: team.treasury + refund,
    ...(active && { departed: addDeparture(team, { player, reason: "fired", at: now }) }),
  };
  return { kind: "fired", fired: { player, refund, before: team, after } };
}

export function undoable(team: Team | null, fired: Fired | null): Fired | null {
  return team !== null && fired?.after === team ? fired : null;
}
