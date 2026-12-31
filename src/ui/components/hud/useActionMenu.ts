import { kickoffTurnOf } from "../../../game/kickoff/kickRecord";
import type { BlockReplacement } from "../../../types/BlockReplacement";
import { type UIEvents } from "../../../types/events";
import { useState } from "react";
import { MatchRegistry } from "../../../services/MatchServices";
import { type Player } from "../../../types/Player";
import { GamePhase, type GameState } from "../../../types/GameState";
import type { ActionType, GameEventNames, MovementHalf } from "../../../types/events";
import { noActionAvailability } from "../../../game/rules/actionAvailability";
import type { ActionMenu, MenuRequest } from "../../../services/actionMenu";
import { mayLeaveBall } from "../../../game/rules/fumblerooski";
import { holdsMeasure } from "../../../game/inducements/matchInducements";
import { DesperateMeasure } from "../../../game/inducements/desperateMeasures";
import type { TeamMateMode } from "../../../game/rules/throwTeammate";
import type { TurnSpend } from "../../../game/rules/turnSpend";

export interface MenuTurnData {
  phase: GamePhase;
  activeTeamId: string | null;
  spend?: TurnSpend | null;
  movementUsed?: Map<string, number> | Readonly<Record<string, number>>;
}

const EMPTY_MENU: ActionMenu = { availability: noActionAvailability(), rivals: [] };

export function actingSide(
  turnData: { phase: GamePhase; activeTeamId: string | null },
  player: Player | null
): string | null {
  if (turnData.phase !== GamePhase.KICKOFF) return turnData.activeTeamId;
  if (!player || !MatchRegistry.isInitialized()) return null;
  const { gameService } = MatchRegistry.getInstance();
  const state = gameService.getState();
  const acts =
    kickoffTurnOf(state)?.play.kind === "actions" &&
    gameService.canActivate(player.id);
  return acts ? state.turn.teamId : null;
}

export function hasFinished(player: Player): boolean {
  if (!MatchRegistry.isInitialized()) return false;
  const { gameService } = MatchRegistry.getInstance();
  return gameService.getState().activePlayer?.id !== player.id && gameService.hasPlayerActed(player.id);
}

export function leavesBall(player: Player | null): boolean {
  if (!player || !MatchRegistry.isInitialized()) return false;
  const gs = MatchRegistry.getInstance().gameService;
  return mayLeaveBall(gs.getState(), gs.getPlayerById(player.id) ?? player);
}

export function razzleDazzle(player: Player | null) {
  const state = MatchRegistry.isInitialized()
    ? MatchRegistry.getInstance().gameService.getState()
    : null;
  if (!player || !state)
    return {
      declaration: null,
      secondActionAfter: undefined,
      canRazzle: false,
    };
  const declaration =
    state.activePlayer?.id === player.id ? state.activePlayer : null;
  return {
    declaration,
    secondActionAfter: declaredSecondAction(declaration),
    canRazzle: canOfferRazzle(state, player, declaration),
  };
}

function movementUsed(player: Player, turnData: MenuTurnData): number {
  if (MatchRegistry.isInitialized())
    return MatchRegistry.getInstance().gameService.getMovementUsed(
      player.id
    );
  const used = turnData.movementUsed;
  return used instanceof Map
    ? (used.get(player.id) ?? 0)
    : (used?.[player.id] ?? 0);
}

export function useMovementFlag(player: Player | null, turnData: MenuTurnData) {
  const [moved, setMoved] = useState(false);
  const [inputs, setInputs] = useState({ player, turnData });
  if (inputs.player !== player || inputs.turnData !== turnData) {
    setInputs({ player, turnData });
    if (player)
      setMoved(movementUsed(player, turnData) > 0 && !player.hasActed);
  }
  return [moved, setMoved] as const;
}

export function readActionMenu(request: MenuRequest): ActionMenu {
  if (!MatchRegistry.isInitialized()) return EMPTY_MENU;
  return MatchRegistry.getInstance().actionMenu(request);
}

function declaredSecondAction(
  declaration: GameState["activePlayer"]
): ActionType | undefined {
  return declaration?.razzleDazzle?.awaitingSecond
    ? declaration.razzleDazzle.actions[0]
    : undefined;
}
export function menuActionRequest(
  playerId: string,
  action: ActionType,
  options: {
    blockReplacement?: BlockReplacement | undefined;
    half?: MovementHalf | undefined;
    against?: string | undefined;
    teamMateMode?: TeamMateMode | undefined;
    razzleOn: boolean;
    canRazzle: boolean;
  }
): UIEvents[typeof GameEventNames.UI_ActionSelected] {
  const { blockReplacement, half, against, teamMateMode, razzleOn, canRazzle } = options;
  return {
    action,
    playerId,
    ...(blockReplacement !== undefined && { blockReplacement }),
    ...(half !== undefined && { half }),
    ...(against !== undefined && { against }),
    ...(teamMateMode !== undefined && { teamMateMode }),
    ...(razzleOn && canRazzle && action !== "forgoe" && { razzleDazzle: true }),
  };
}

function canOfferRazzle(
  state: GameState,
  player: Player,
  declaration: GameState["activePlayer"]
): boolean {
  return (
    !kickoffTurnOf(state) &&
    !declaration?.committed &&
    !declaration?.razzleDazzle &&
    holdsMeasure(state, player.teamId, DesperateMeasure.RAZZLE_DAZZLE)
  );
}
