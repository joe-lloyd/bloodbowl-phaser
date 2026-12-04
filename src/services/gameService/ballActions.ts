import { type BallId, ballOnSquare, placeBall, restingBall } from "@/game/rules/balls";
import { ballMoved, moveBall } from "@/game/rules/turnSpend";
import { GameEventNames } from "@/types/events";
import { GamePhase } from "@/types/GameState";
import { type Player } from "@/types/Player";
import { SkillType, hasSkill } from "@/types/Skills";
import {
  PassController,
  type PassType,
} from "@/game/controllers/PassController";
import { type GameOperation } from "@/game/core/GameOperation";
import { PassOperation } from "@/game/operations/PassOperation";
import { HandoffOperation } from "@/game/operations/HandoffOperation";
import { PuntOperation } from "@/game/operations/PuntOperation";
import { isLegalHandoffTarget } from "@/game/rules/handoff";
import { hungryWithNoThrall } from "@/game/rules/bloodlust";
import { weatherEffects } from "@/game/rules/weather";
import { carrierMayPass } from "@/game/kickoff/ballConditions";
import { pitchSquare } from "./squares";
import type { GameParts } from "./parts";
import {
  awaitingSecondAction,
  biteBeforeBallAction,
  takeUnsatedBloodlust,
} from "./activation";
import { isWallSquare } from "../../game/rules/pitchSquares";
import { pathCrossesOffPitch } from "../../game/rules/passPath";
import { activeLayout, activeRules } from "../../game/variants/activeMatch";
import { playerAt } from "../../game/seating";

interface Square {
  x: number;
  y: number;
}
export function placeAndShowBall(
  parts: GameParts,
  ball: BallId,
  at: Square
): void {
  placeBall(parts.state, ball, at);
  parts.eventBus.emit(GameEventNames.BallPlaced, { x: at.x, y: at.y });
}

interface ActionStart {
  success: boolean;
  result?: string;
}

export function throwBall({
  parts,
  passerId,
  target,
  hailMary,
}: {
  parts: GameParts;
  passerId: string;
  target: Square;
  hailMary: boolean;
}): ActionStart {
  if (awaitingSecondAction(parts, passerId))
    return { success: false, result: "second-action-not-declared" };

  if (parts.state.phase !== GamePhase.PLAY) {
    return { success: false, result: "Not in play phase" };
  }

  console.log(
    `[GameService] Starting Pass Action: ${passerId} -> ${String(target.x)},${String(target.y)}`
  );

  const carrier = transferCarrier(parts, passerId, "pass");
  if (!carrier.ok) return carrier.error;
  const { player: passer, position } = carrier;
  const refusal = passTargetRefusal({
    parts,
    passer,
    from: position,
    target,
    hailMary,
  });
  if (refusal) return { success: false, result: refusal };

  const pass = new PassOperation(passerId, target.x, target.y, hailMary);
  const bites = startTransfer(parts, { passerId, transfer: "pass", ball: carrier.ball }, pass);
  return { success: true, result: bites ? "Bloodlust: bite before the pass" : "Pass Started" };
}

function holdsBall(parts: GameParts, passerId: string, square: Square) {
  if (parts.ballManager.hasBall(passerId)) return true;
  return ballOnSquare(parts.state, square);
}

interface PassAttempt {
  parts: GameParts;
  passer: Player;
  from: Square;
  target: Square;
  hailMary: boolean;
}

function passPathRefusal({
  parts,
  passer,
  from,
  target,
}: PassAttempt): string | null {
  if (pathCrossesOffPitch(activeLayout(), from, target)) {
    return "The pass would cross a corner of the pitch";
  }
  if (activeRules().format.passesMayTargetRivals) return null;
  const occupant = playerAt(parts.seating, target);
  return occupant && occupant.teamId !== passer.teamId
    ? "A pass cannot target an opposing player"
    : null;
}

function passTargetRefusal(attempt: PassAttempt): string | null {
  const { parts, passer, from, target, hailMary } = attempt;
  if (hailMary && !hasSkill(passer.skills, SkillType.HAIL_MARY_PASS)) {
    return "Player does not have Hail Mary Pass";
  }
  if (!carrierMayPass(parts.state)) {
    return "Sticky Sludge: the ball carrier cannot Pass this drive";
  }
  if (!pitchSquare(target) && !isWallSquare(target)) {
    return "Target is off the pitch";
  }
  const pathRefusal = passPathRefusal(attempt);
  if (pathRefusal) return pathRefusal;

  if (hailMary) return weatherRefusal(parts, "Long Bomb");
  if (PassController.rangeValue(from, { x: target.x, y: target.y }) === null) {
    return "Target is beyond the Range Ruler";
  }
  const { type } = parts.passController.measureRange(from, {
    x: target.x,
    y: target.y,
  });
  return weatherRefusal(parts, type);
}

function weatherRefusal(parts: GameParts, type: PassType): string | null {
  const allowed = weatherEffects(parts.state.weather).passTypes;
  if (allowed.includes(type)) return null;
  const only = allowed.length === 1 ? "a Quick Pass" : "a Quick or Short Pass";
  return `${parts.state.weather}: only ${only} may be attempted`;
}

export function handOffBall(
  parts: GameParts,
  passerId: string,
  targetPlayerId: string
): ActionStart {
  if (awaitingSecondAction(parts, passerId))
    return { success: false, result: "second-action-not-declared" };
  if (parts.state.phase !== GamePhase.PLAY) {
    return { success: false, result: "Not in play phase" };
  }

  const carrier = transferCarrier(parts, passerId, "handoff");
  if (!carrier.ok) return carrier.error;
  const { player: passer } = carrier;

  const target = parts.game.getPlayerById(targetPlayerId);
  if (!target?.gridPosition) {
    return { success: false, result: "Target not found" };
  }
  if (!isLegalHandoffTarget(passer, target)) {
    return { success: false, result: "Illegal hand-off target" };
  }

  const handoff = new HandoffOperation(passerId, targetPlayerId);
  const bites = startTransfer(parts, { passerId, transfer: "handoff", ball: carrier.ball }, handoff);
  return { success: true, result: bites ? "Bloodlust: bite before the hand-off" : "Hand-off Started" };
}

export function puntBall({
  parts,
  playerId,
  facingX,
  facingY,
}: {
  parts: GameParts;
  playerId: string;
  facingX: number;
  facingY: number;
}): void {
  if (awaitingSecondAction(parts, playerId)) return;
  const player = parts.game.getPlayerById(playerId);
  if (
    !player?.gridPosition ||
    parts.state.turn.hasPunted ||
    parts.state.activePlayer?.id !== playerId ||
    parts.state.activePlayer.action !== "punt" ||
    !hasSkill(player.skills, SkillType.PUNT) ||
    !parts.ballManager.hasBall(playerId)
  ) {
    return;
  }
  parts.state.turn.hasPunted = true;
  parts.flowManager.add(new PuntOperation(playerId, facingX, facingY));
}

type Transfer = "pass" | "handoff";

const refused = (result: string) => ({
  ok: false as const,
  error: { success: false, result },
});

function transferCarrier(
  parts: GameParts,
  playerId: string,
  transfer: Transfer
):
  | { ok: true; player: Player; position: Square; ball: BallId }
  | { ok: false; error: ActionStart } {
  const player = parts.game.getPlayerById(playerId);
  if (!player?.gridPosition) return refused("Player not found");
  if (!holdsBall(parts, playerId, player.gridPosition))
    return refused("Player does not have ball");
  const ball = restingBall(parts.state, player.gridPosition);
  if (ballMoved(parts.state.turn.spend, transfer, ball))
    return refused("This ball was already passed or handed off this turn");
  if (hungryWithNoThrall(parts.state, player, parts.game.getTeammates(playerId)))
    return refused(`${player.playerName} must bite an adjacent Thrall Lineman first`);
  return { ok: true, player, position: player.gridPosition, ball };
}

function startTransfer(
  parts: GameParts,
  { passerId, transfer, ball }: { passerId: string; transfer: Transfer; ball: BallId },
  operation: GameOperation
): boolean {
  const start = (next: boolean) => {
    parts.state.turn.spend = moveBall(parts.state.turn.spend, transfer, ball);
    parts.flowManager.add(operation, next);
  };
  if (!takeUnsatedBloodlust(parts, passerId)) {
    start(false);
    return false;
  }
  biteBeforeBallAction(parts, passerId, () => {
    start(true);
  });
  return true;
}
