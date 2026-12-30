import { kickoffTurnOf } from "../game/kickoff/kickRecord";
import { isTurnRunning } from "../game/kickoff/kickoffTurn";
import type { PendingDecision } from "../headless/protocol";
import { decisionOwner } from "../network/OwnershipGate";
import { type GameState, GamePhase, SubPhase } from "../types/GameState";
import type { Mirror } from "./Mirror";

function ownsPending(mirror: Mirror, pending: PendingDecision, teamId: string): boolean {
  const owner = decisionOwner(pending, {
    activeTeamId: mirror.state.activeTeamId,
    pendingDecision: pending,
    teamIdOfPlayer: (playerId) => mirror.playerById(playerId)?.teamId,
    hostTeamId: teamId,
  });
  return owner === teamId;
}

function ownsSetup(state: GameState, teamId: string): boolean {
  const { setup, subPhase, activeTeamId } = state;
  const isPlacing =
    subPhase === SubPhase.SETUP_KICKING || subPhase === SubPhase.SETUP_RECEIVING;
  const isOpen =
    !setup?.confirmedTeamIds.includes(teamId) || setup.swarming?.teams[teamId] !== undefined;
  return activeTeamId === teamId && isPlacing && isOpen;
}

function ownsPlay(state: GameState, teamId: string): boolean {
  const { activeTeamId, kick, phase } = state;
  if (phase === GamePhase.KICKOFF && !kickoffTurnOf(state))
    return activeTeamId !== null && activeTeamId !== teamId && !kick;
  return isTurnRunning(state) && activeTeamId === teamId;
}

export function ownsDecision(mirror: Mirror, teamId: string): boolean {
  const { state, pending } = mirror;
  if (pending) return ownsPending(mirror, pending, teamId);
  const { pregameInducements: pregame } = state;
  if (pregame && !pregame.complete) return pregame.offer?.confirmed[teamId] !== true;
  return state.phase === GamePhase.SETUP
    ? ownsSetup(state, teamId)
    : ownsPlay(state, teamId);
}
