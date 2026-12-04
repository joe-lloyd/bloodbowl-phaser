import { type BallId, ballAt, mayTakeBall, placeBall } from "../rules/balls";
import { type Player, PlayerStatus } from "@/types/Player";
import { GameEventNames } from "../../types/events";
import { PickupOperation } from "../operations/PickupOperation";
import { BounceOperation } from "../operations/BounceOperation";
import { type IGameService } from "@/services/interfaces/IGameService";
import { type FlowContext } from "../core/GameFlowManager";
import { steadyFootingSaves } from "../rules/steadyFooting";
import { scoresAt } from "../rules/frames";
import { everyone, opponentsOf, playerById, seatOf } from "../seating";
import { withRerollOffer, foldTrigger, adjacentStanding } from "../skills";
import { moveAllowance } from "../skills/movement";
import { withDriveModifiers } from "../kickoff/driveEffects";
import {
  type JumpDeclaredContext,
  type JumpResolvedContext,
} from "../skills/SkillRule";
import { JUMP_COST, jumpRushes, legalJumpTargets } from "../rules/jump";
import { trapdoorOpens } from "../inducements/matchInducements";
import { isSecuringBall } from "../rules/secureBall";
import {
  type MovementDeps,
  type Square,
  diveIntoVacated,
  dropThroughTrapdoor,
  fallOver,
  finishIfSpent,
  heldInSquare,
  movementUsed,
  rollRush,
} from "./movementShared";

interface JumpRun {
  deps: MovementDeps;
  player: Player;

  maView: Player;
  context: FlowContext | undefined;
  gameService: IGameService | undefined;
  from: Square;
  target: Square;

  over: Square;

  opponents: Player[];
  preUsed: number;
  ball: BallId | undefined;
}

export async function jumpPlayer(
  deps: MovementDeps,
  playerId: string,
  target: Square,
  context?: FlowContext
): Promise<void> {
  const prepared = prepareJump(deps, playerId, target, context);
  if (!prepared.ok) throw new Error(prepared.reason);
  const { jump } = prepared;
  const { player, gameService } = jump;
  const { eventBus, diceController } = deps;

  const ma = jump.maView.stats.MA;
  const rushesNeeded = jumpRushes(jump.preUsed, ma);
  const rushesBefore = jump.preUsed + JUMP_COST - ma - rushesNeeded;
  for (let i = 0; i < rushesNeeded; i++) {
    const rush = rushesBefore + i + 1;
    const check = await rollRush(deps, { player, rush }, gameService);
    if (
      !check.success &&
      !(await steadyFootingSaves(player, diceController, eventBus, gameService))
    ) {
      fallOnRush(jump);
      return;
    }
  }

  const jumpCtx = jumpDeclaredContext(jump);

  const leftMarkers = adjacentStanding(jump.from, jump.opponents);
  await foldTrigger("onJumpDeclared", leftMarkers, jumpCtx);
  if (!jumpCtx.escapeCancelled) {
    await foldTrigger("onJumpDeclared", [player], jumpCtx);
  }
  for (const t of jumpCtx.triggers) {
    eventBus.emit(GameEventNames.SkillTriggered, t);
  }

  if (jumpCtx.escapeCancelled) {
    deps.callbacks.onActivationFinished(playerId);
    return;
  }
  const modifier = jumpCtx.negativeModifier + jumpCtx.bonusModifier;

  const rollJump = () =>
    diceController.rollSkillCheck(
      { reason: "Jump",target: player.stats.AG,modifier,playerName: player.playerName }    );
  const rolled = gameService
    ? await withRerollOffer({ gameService, eventBus }, player, "jump", rollJump)
    : rollJump();
  deps.state.turn.movementUsed.set(playerId, jump.preUsed + JUMP_COST);

  const resolvedCtx = jumpResolvedContext(jump, rolled, modifier);
  await foldTrigger("onJumpResolved", leftMarkers, resolvedCtx);
  for (const t of resolvedCtx.triggers) {
    eventBus.emit(GameEventNames.SkillTriggered, t);
  }
  diveIntoVacated(eventBus, {
    diverId: resolvedCtx.proneInVacated,
    opponents: jump.opponents,
    mover: player,

    vacated: jump.from,
    landing: target,
  });

  const saved =
    !resolvedCtx.success &&
    (await steadyFootingSaves(player, diceController, eventBus, gameService));
  if (!resolvedCtx.success && !saved) {
    fallFromJump(jump, rolled.roll);
    return;
  }
  const pickupContext = landJump(jump, resolvedCtx.success, rolled.roll);
  if (!pickupContext) return;

  const pickupOp = new PickupOperation(playerId);
  await pickupOp.execute(pickupContext);
  if (pickupOp.success) finishAfterPickup(jump);
}

function prepareJump(
  deps: MovementDeps,
  playerId: string,
  target: Square,
  context: FlowContext | undefined
): { ok: true; jump: JumpRun } | { ok: false; reason: string } {
  const { state, eventBus } = deps;
  const player = playerById(deps.seating, playerId);
  if (!player?.gridPosition) return { ok: false, reason: "Player not found!" };

  if (heldInSquare(eventBus, player))
    return { ok: false, reason: "Cannot move" };
  if (player.status !== PlayerStatus.ACTIVE) {
    return { ok: false, reason: "Only a Standing player may Jump" };
  }

  const maView = withDriveModifiers(player, state);

  const from = { ...player.gridPosition };
  const over = jumpedSquare(deps, player, from, target);
  if (!over) {
    eventBus.emit(
      GameEventNames.UI_Notification,
      "You may only Jump over an adjacent player into their push-back squares"
    );
    return { ok: false, reason: "Invalid Jump" };
  }

  const preUsed = movementUsed(state, playerId);
  if (preUsed + JUMP_COST > moveAllowance(maView)) {
    eventBus.emit(
      GameEventNames.UI_Notification,
      `${player.playerName} does not have the Movement to Jump`
    );
    return { ok: false, reason: "Not enough movement to Jump" };
  }
  const jump: JumpRun = {
    deps,
    player,
    maView,
    context,
    gameService: context?.gameService,
    from,
    target,
    over,
    opponents: opponentsOf(deps.seating, player.teamId).filter(
      (p) => p.status === PlayerStatus.ACTIVE && p.gridPosition
    ),
    preUsed,
    ball: ballAt(state, from),
  };
  return { ok: true, jump };
}

function jumpedSquare(
  { seating }: MovementDeps,
  player: Player,
  from: Square,
  target: Square
): Square | undefined {
  return legalJumpTargets(player, from, everyone(seating)).find(
    (t) => t.dest.x === target.x && t.dest.y === target.y
  )?.over;
}

function fallOnRush(jump: JumpRun): void {
  const { deps, player } = jump;
  player.status = PlayerStatus.PRONE;
  deps.state.turn.movementUsed.set(player.id, moveAllowance(jump.maView));
  fallOver(deps, {
    player,
    square: jump.from,
    carried: jump.ball,
    context: jump.context,
    slip: { cause: "rush" },
    reason: "Failed Rush",
  });
  deps.callbacks.onActivationFinished(player.id);
}

function jumpDeclaredContext(jump: JumpRun): JumpDeclaredContext {
  const { deps, gameService, from, target, opponents } = jump;
  const markFrom = -deps.dodgeController.calculateDodgeModifiers(
    from,
    opponents
  );
  const markTo = -deps.dodgeController.calculateDodgeModifiers(
    target,
    opponents
  );
  const penalty = Math.max(markFrom, markTo);
  return {
    player: jump.player,
    from,
    to: { ...target },
    over: { ...jump.over },
    negativeModifier: -penalty,
    bonusModifier: 0,
    ...(gameService && { decisions: gameService.getDecisionService(), arbiter: gameService.getRerollArbiter() }),
    ...(jump.context?.flowManager !== undefined && { flow: jump.context?.flowManager }),
    dice: deps.diceController,
    triggers: [],
  };
}

function jumpResolvedContext(
  jump: JumpRun,
  rolled: { roll: number; success: boolean },
  modifier: number
): JumpResolvedContext {
  const { player, gameService } = jump;
  return {
    player,
    from: jump.from,
    to: { ...jump.target },
    naturalRoll: rolled.roll,
    target: player.stats.AG,
    modifiers: modifier,
    success: rolled.success,
    ...(gameService && { decisions: gameService.getDecisionService(), arbiter: gameService.getRerollArbiter() }),
    ...(jump.context?.flowManager !== undefined && { flow: jump.context?.flowManager }),
    dice: jump.deps.diceController,
    triggers: [],
  };
}

function landJump(
  jump: JumpRun,
  success: boolean,
  roll: number
): FlowContext | undefined {
  const { deps, player, from, ball, context } = jump;
  const destination = success || roll !== 1 ? jump.target : from;
  player.gridPosition = { ...destination };
  deps.eventBus.emit(GameEventNames.PlayerMoved, {
    playerId: player.id,
    from,
    to: { ...destination },
    path: [from, { ...destination }],
    ...(ball !== undefined && { ballFrom: from, ballPath: [from, { ...destination }] }),
    ballJoinStep: 0,
    jumped: destination !== from,
  });
  if (
    destination !== from &&
    trapdoorOpens(deps.state, deps.diceController, player, destination)
  ) {
    dropThroughTrapdoor(
      deps,
      player,
      destination,
      ball,
      context?.flowManager
    );
    return undefined;
  }
  if (ball !== undefined) {
    if (scoreEndsJump(jump, ball, destination)) return undefined;
  } else if (context && mayPickUp(jump, destination)) {
    return context;
  }
  finishIfSpent(jump.deps, jump.player);
  return undefined;
}

function mayPickUp(jump: JumpRun, destination: Square): boolean {
  const lying = ballAt(jump.deps.state, destination);
  if (lying === undefined) return false;
  if (mayTakeBall(jump.deps.state, jump.player, lying)) return true;
  knockAside(jump, destination, lying);
  return false;
}

function knockAside(jump: JumpRun, square: Square, ball: BallId): void {
  jump.context?.flowManager.add(new BounceOperation(square, { ball, bounces: 1 }));
}

function scoreEndsJump(
  jump: JumpRun,
  ball: BallId,
  destination: Square
): boolean {
  const { deps, player } = jump;
  const lying = ballAt(deps.state, destination);
  jump.gameService?.placeBall(ball, destination);
  placeBall(deps.state, ball, destination);
  deps.eventBus.emit(GameEventNames.BallPlaced, { ...destination });
  if (lying !== undefined && lying !== ball) knockAside(jump, destination, lying);
  const { frame } = seatOf(deps.seating, player.teamId);
  if (!scoresAt(frame, destination)) return false;
  deps.callbacks.onTouchdown?.(player.teamId, player.id);
  return deps.callbacks.scoreRun() === "stop";
}

function finishAfterPickup(jump: JumpRun): void {
  if (isSecuringBall(jump.deps.state, jump.player.id)) {
    jump.deps.callbacks.onActivationFinished(jump.player.id);
    return;
  }
  finishIfSpent(jump.deps, jump.player);
}

function fallFromJump(jump: JumpRun, roll: number): void {
  const { deps, player, from } = jump;
  const fallSquare = roll === 1 ? from : { ...jump.target };
  player.gridPosition = { ...fallSquare };
  player.status = PlayerStatus.PRONE;
  if (fallSquare.x !== from.x || fallSquare.y !== from.y) {
    deps.eventBus.emit(GameEventNames.PlayerMoved, {
      playerId: player.id,
      from,
      to: { ...fallSquare },
      path: [from, { ...fallSquare }],
      ...(jump.ball !== undefined && { ballFrom: from, ballPath: [from, { ...fallSquare }] }),
      ballJoinStep: 0,
      jumped: true,
    });
  }
  fallOver(deps, {
    player,
    square: fallSquare,
    carried: jump.ball,
    context: jump.context,
    reason: "Failed Jump",
  });
  deps.callbacks.onActivationFinished(player.id);
}
