import type { Player } from "../types/Player";
import type { ActionType } from "../types/events";
import {
  canBlitzTo,
  canFoulFrom,
  computeActionAvailability,
  restrictAvailability,
  type ActionAvailability,
} from "../game/rules/actionAvailability";
import { kickoffTurnAllows } from "../game/kickoff/kickoffTurn";
import { ballInReach, groundBall } from "../game/rules/balls";
import { spendFor } from "../game/inducements/matchInducements";
import { freshSpend, maySpend, type TurnSpend } from "../game/rules/turnSpend";
import type { IGameService } from "./interfaces/IGameService";

export type TargetState = "open" | "spent" | "out-of-reach";

export interface RivalTarget {
  teamId: string;
  name: string;
  blitz: TargetState;
  foul: TargetState;
}

export interface ActionMenu {
  availability: ActionAvailability;
  rivals: RivalTarget[];
}

export interface MenuRequest {
  player: Player;
  spend: TurnSpend | null | undefined;
  hasMovedInAction: boolean;
  secondActionAfter: ActionType | undefined;
}

function rivalTargets(gs: IGameService, player: Player, ledger: TurnSpend): RivalTarget[] {
  if (!player.gridPosition) return [];
  const rivals = gs.getTeams().filter(({ id }) => id !== player.teamId);
  if (rivals.length < 2) return [];
  const ends = [player.gridPosition, ...gs.getAvailableMovements(player.id, "jump")];
  const state = (kind: "blitz" | "foul", teamId: string, reach: typeof canBlitzTo) => {
    if (!maySpend(ledger, { kind, against: teamId })) return "spent";
    const team = gs.getOpponents(player.teamId).filter((o) => o.teamId === teamId);
    return team.some((o) => reach(o, ends)) ? "open" : "out-of-reach";
  };
  return rivals.map(({ id, name }) => ({
    teamId: id,
    name,
    blitz: state("blitz", id, canBlitzTo),
    foul: state("foul", id, canFoulFrom),
  }));
}

export function referenceActionMenu(gs: IGameService, request: MenuRequest): ActionMenu {
  const { hasMovedInAction, secondActionAfter } = request;
  const player = gs.getPlayerById(request.player.id) ?? request.player;
  const state = gs.getState();
  const spend = spendFor(state, player.teamId, request.spend ?? freshSpend());
  const reachable = gs.getAvailableMovements(player.id, "jump");
  const here = player.gridPosition;
  const normal = computeActionAvailability({
    player,
    ballPosition: (here && ballInReach(state, here, reachable)) ?? groundBall(state),
    opponents: gs.getOpponents(player.teamId),
    teammates: gs.getTeammates(player.id),
    reachable,
    turn: {
      spend,
      hasPunted: state.turn.hasPunted === true,
      hasThrownBomb: state.turn.hasThrownBomb,
      hasSecuredBall: state.turn.hasSecuredBall === true,
      hasThrownTeamMate: state.turn.hasThrownTeamMate,
      hasKickedTeamMate: state.turn.hasKickedTeamMate,
    },
    hasMovedInAction,
    ...(secondActionAfter !== undefined && { secondActionAfter }),
  });
  return {
    availability: restrictAvailability(normal, (action) => kickoffTurnAllows(state, action)),
    rivals: rivalTargets(gs, player, spend),
  };
}
