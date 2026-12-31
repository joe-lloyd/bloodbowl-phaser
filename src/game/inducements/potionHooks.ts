import { type IEventBus } from "@/services/EventBus";
import { type GameState } from "@/types/GameState";
import { type Player, PlayerStatus } from "@/types/Player";
import { GameEventNames } from "@/types/events";
import type { DiceController } from "../controllers/DiceController";
import { getDriveEffects } from "../kickoff/driveEffects";
import { movePlayerToBox } from "../rules/playerLocation";
import { killPlayer } from "./potionShared";
import { hasPotionEffect } from "./variantState";
import { scoresAt, wideZoneOf } from "../rules/frames";
import { activeLayout } from "../variants/activeMatch";
import { twoTeamFrames } from "../variants/pitchLayouts";

interface Square {
  x: number;
  y: number;
}

const ableToAct = (player: Player) =>
  !!player.gridPosition &&
  (player.status === PlayerStatus.ACTIVE ||
    player.status === PlayerStatus.PRONE);

export function actFirstBlocks(
  { state, turnedOver }: { state: GameState; turnedOver: (playerId: string) => boolean },
  player: Player,
  teammates: readonly Player[]
): boolean {
  if ([...state.turn.activatedPlayerIds].some((id) => !turnedOver(id)) || state.activePlayer)
    return false;
  if (hasPotionEffect(state, player.id, "act-first")) return false;
  return teammates.some(
    (mate) =>
      mate.id !== player.id &&
      ableToAct(mate) &&
      !turnedOver(mate.id) &&
      hasPotionEffect(state, mate.id, "act-first")
  );
}

function inWideOrEndZone(square: Square): boolean {
  const frames = twoTeamFrames(activeLayout());
  return (
    wideZoneOf(frames[0], square) !== null ||
    frames.some((frame) => scoresAt(frame, square))
  );
}

export interface PotionHookServices {
  state: GameState;
  eventBus: IEventBus;
  carries: (player: Player) => boolean;
  dropBall: (square: Square) => void;
}

function leavePitch(
  services: PotionHookServices,
  player: Player,
  square: Square
): void {
  const carrying = services.carries(player);
  movePlayerToBox(player, { box: "reserves" }, services.eventBus);
  if (carrying) services.dropBall(square);
}

export function orcaColaBreak(
  services: PotionHookServices,
  player: Player
): boolean {
  const square = player.gridPosition;
  if (!square || player.status !== PlayerStatus.ACTIVE) return false;
  if (!hasPotionEffect(services.state, player.id, "orca-cola")) return false;
  if (!inWideOrEndZone(square)) return false;
  leavePitch(services, player, square);
  getDriveEffects(services.state).playerModifiers[player.id] = {
    ...getDriveEffects(services.state).playerModifiers[player.id],
    confinedToReserves: true,
  };
  services.eventBus.emit(
    GameEventNames.UI_GameLog,
    `Orca-Cola: ${player.playerName} heads to the concession stand for the rest of the drive`
  );
  return true;
}

export function fungusBeerCollapse(
  services: PotionHookServices,
  dice: DiceController,
  players: readonly Player[]
): Player[] {
  const drinkers = players.filter(
    (player) =>
      player.status !== PlayerStatus.DEAD &&
      hasPotionEffect(services.state, player.id, "fungus-beer")
  );
  return drinkers.filter((player) => {
    if (dice.rollD6(`Fungus Beer (${player.playerName})`, player.teamId) > 1)
      return false;
    const square = player.gridPosition;
    const carrying = services.carries(player);
    killPlayer(player, services.eventBus);
    if (square && carrying) services.dropBall(square);
    services.eventBus.emit(
      GameEventNames.UI_GameLog,
      `Fungus Beer: ${player.playerName} drops dead`
    );
    return true;
  });
}
