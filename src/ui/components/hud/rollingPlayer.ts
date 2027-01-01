import { MatchRegistry } from "../../../services/MatchServices";
import type { Player } from "../../../types/Player";

export interface Trigger {
  playerId: string;
  skill: string;
}

interface Rolled {
  rollType: string;
  teamId?: string | undefined;
}

function actingPlayer(): Player | undefined {
  const { gameService } = MatchRegistry.getInstance();
  const id = gameService.getState().activePlayer?.id;
  return id === undefined ? undefined : gameService.getPlayerById(id);
}

function namedPlayer({ rollType, teamId }: Rolled): Player | undefined {
  const isNamed = ({ playerName }: Player) => rollType.endsWith(`(${playerName})`);
  const squads = MatchRegistry.getInstance().gameService.getTeams().flatMap(({ players }) => players);
  const named = [actingPlayer() ?? [], squads].flat().filter((player) => isNamed(player));
  return named.find((player) => player.teamId === teamId) ?? named[0];
}

export function rollingPlayer(rolled: Rolled, trigger: Trigger | null): Player | undefined {
  const { rollType, teamId } = rolled;
  const named = namedPlayer(rolled);
  if (named || teamId === undefined) return named;
  if (trigger && rollType.startsWith(trigger.skill))
    return MatchRegistry.getInstance().gameService.getPlayerById(trigger.playerId);
  const acting = actingPlayer();
  return acting?.teamId === teamId ? acting : undefined;
}

export class ActionChain {
  private turn = "";
  private actor: string | undefined;

  current(): string | undefined {
    const state = MatchRegistry.getInstance().gameService.getState();
    const turn = [state.phase, state.turn.isHalf2, state.turn.turnNumber, state.activeTeamId].join(":");
    this.actor = state.activePlayer?.id ?? (turn === this.turn ? this.actor : undefined);
    this.turn = turn;
    return this.actor === undefined ? undefined : `${turn}:${this.actor}`;
  }
}
