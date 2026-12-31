import { settleActivationRoll } from "./activationRoll";
import { errorText } from "../../../ui/errorText";
import { GameEventNames } from "@/types/events";
import { getActiveOnlineMatch } from "@/network/OnlineMatch";
import type { GameplayInteractionController } from "./GameplayInteractionController";
import {
  type FinishKind,
  type PlanFinish,
  currentFinish,
  declarationOptions,
  finishKey,
  needsContact,
  plannedActor,
  reachNextTo,
  scenePlayer,
} from "./plan";
import { type Player, PlayerStatus } from "@/types/Player";
import type { RouteStep } from "../../rules/jump";
import type { FinishPick } from "../../rules/actionPlan";
import { showSteps } from "./movement";
import { handoffTargetRefusalReason } from "../../rules/handoff";
import { isThrowTeammateInRange } from "../../rules/throwTeammate";
import { planProblem, publishPlan } from "./planSummary";
import { cancelAction } from "./actionModes";
import { previewAim, previewSquare } from "./previews";
import { afterMove, paintPlannedRoute, refreshPlayerVisualization, walkRoute } from "./routes";
import { adjacentTo } from "./squares";
import { FINISHERS, type SquareClick } from "./stepClicks";

function refusesTarget(c: GameplayInteractionController, kind: FinishKind, target: Player | null): boolean {
  const hander = c.selectedPlayerId ? c.gameService.getPlayerById(c.selectedPlayerId) : undefined;
  if (kind !== "handoff" || !hander || !target) return false;
  const reason = handoffTargetRefusalReason(plannedActor(c, hander), target);
  if (!reason || reason === "not adjacent") return false;
  c.eventBus.emit(GameEventNames.UI_Notification, `Cannot hand off to ${target.playerName}: ${reason}.`);
  return true;
}

function refusesAim(c: GameplayInteractionController, kind: FinishKind, aim: SquareClick): boolean {
  const thrower = c.selectedPlayerId ? c.gameService.getPlayerById(c.selectedPlayerId) : undefined;
  const from = thrower ? plannedActor(c, thrower).gridPosition : undefined;
  if (kind !== "throwTeamMate" || !from || isThrowTeammateInRange(from, aim)) return false;
  c.eventBus.emit(
    GameEventNames.UI_Notification,
    "Out of range — a team-mate can only be thrown to Quick or Short range!"
  );
  return true;
}

function showFinishStep(c: GameplayInteractionController, kind: FinishKind): void {
  if (c.currentStepId === kind || c.actionSteps.every((step) => step.id !== kind)) return;
  c.currentStepId = kind;
  showSteps(c);
  if (c.selectedPlayerId) refreshPlayerVisualization(c, c.selectedPlayerId);
}

export function planFinishAt(
  c: GameplayInteractionController,
  kind: FinishKind,
  click: SquareClick
): Promise<void> | void {
  const locked = currentFinish(c);
  if (locked?.x === click.x && locked.y === click.y) return goPlan(c);
  if (refusesTarget(c, kind, click.player) || refusesAim(c, kind, click)) return;
  if (needsContact(kind) && !reachNextTo(c, click)) return;
  c.jumpTargeting = false;
  c.finish = { kind, key: finishKey(c), x: click.x, y: click.y, targetId: click.player?.id ?? null, pick: "plain" };
  showFinishStep(c, kind);
  previewSquare(c, click.x, click.y);
  publishPlan(c);
}

export function pickFinish(c: GameplayInteractionController, pick: FinishPick): void {
  const finish = currentFinish(c);
  if (c.isBusy || !finish) return;
  c.finish = { ...finish, pick };
  previewSquare(c, finish.x, finish.y);
  publishPlan(c);
}

function stopPlan(c: GameplayInteractionController, playerId: string, why: string): void {
  c.eventBus.emit(GameEventNames.UI_Notification, why);
  c.clearWaypoints();
  c.pitch.clearPath();
  const acting =
    c.selectedPlayerId === playerId &&
    c.gameService.canActivate(playerId) &&
    !c.gameService.hasPlayerActed(playerId);
  if (!acting) {
    c.deselectPlayer();
    return;
  }
  refreshPlayerVisualization(c, playerId);
  publishPlan(c);
}

export async function declarePlanned(c: GameplayInteractionController, playerId: string): Promise<boolean> {
  const planned = c.undeclared;
  c.undeclared = null;
  if (!planned) return true;
  const declared = c.gameService.declareAction({
    playerId,
    action: planned.action,
    ...(planned.blockReplacement && { blockReplacement: planned.blockReplacement }),
    ...declarationOptions(planned),
  });
  if (!declared) {
    stopPlan(c, playerId, `Cannot declare ${planned.action} now.`);
    return false;
  }
  if (await settleActivationRoll(c, playerId, planned.action)) {
    publishPlan(c);
    return true;
  }
  stopPlan(c, playerId, "The activation roll changed the plan.");
  return false;
}

async function standPlanned(c: GameplayInteractionController, playerId: string): Promise<boolean> {
  c.isBusy = true;
  try {
    await c.gameService.standUp(playerId);
  } catch (error) {
    stopPlan(c, playerId, `Cannot stand up: ${errorText(error)}`);
    return false;
  } finally {
    c.isBusy = false;
  }
  afterMove(c, playerId);
  return c.gameService.getPlayerById(playerId)?.status === PlayerStatus.ACTIVE;
}

function risesFirst(c: GameplayInteractionController, playerId: string): boolean {
  return c.gameService.getPlayerById(playerId)?.status === PlayerStatus.PRONE;
}

interface RunningPlan {
  playerId: string;
  route: RouteStep[];
  finish: PlanFinish | null;
}

async function walkPlanned(c: GameplayInteractionController, { playerId, route, finish }: RunningPlan): Promise<boolean> {
  c.isBusy = true;
  paintPlannedRoute(c, playerId, route);
  c.clearWaypoints();
  c.clearRollPreviews();
  let walked: Awaited<ReturnType<typeof walkRoute>>;
  try {
    walked = await walkRoute(c, playerId, route);
  } catch (error) {
    c.isBusy = false;
    stopPlan(c, playerId, `Cannot move: ${errorText(error)}`);
    return false;
  } finally {
    c.isBusy = false;
    if (!c.routeHeld) c.pitch.clearPath();
  }
  if (c.selectedPlayerId !== playerId) return false;
  return finishWalk(c, { playerId, finish }, walked);
}

function finishWalk(
  c: GameplayInteractionController,
  { playerId, finish }: Pick<RunningPlan, "playerId" | "finish">,
  walked: Awaited<ReturnType<typeof walkRoute>>
): boolean {
  if (walked === "cancelled") {
    refreshPlayerVisualization(c, playerId);
    publishPlan(c);
    return false;
  }
  if (typeof walked === "object") {
    c.routeHeld = false;
    c.finish = finish;
    afterMove(c, playerId, walked.remaining);
    previewAim(c);
    return false;
  }
  afterMove(c, playerId);
  return walked === "complete";
}

function finishTarget(c: GameplayInteractionController, finish: PlanFinish): SquareClick | null {
  if (finish.targetId === null) return { x: finish.x, y: finish.y, player: c.getPlayerAt(finish.x, finish.y) };
  const player = scenePlayer(c, finish.targetId);
  const square = player?.gridPosition;
  return player && square ? { x: square.x, y: square.y, player } : null;
}

function finishPlanned(c: GameplayInteractionController, playerId: string, finish: PlanFinish): Promise<void> | void {
  c.clearRollPreviews();
  const click = finishTarget(c, finish);
  const actor = c.gameService.getPlayerById(playerId);
  if (!click || (needsContact(finish.kind) && !adjacentTo(actor?.gridPosition, click))) {
    stopPlan(c, playerId, "The target moved out of reach. Pick a new one.");
    return;
  }
  return FINISHERS[finish.kind](c, click, finish.pick);
}

function activationOver(c: GameplayInteractionController, playerId: string): boolean {
  return c.gameService.getState().activePlayer?.id !== playerId && c.gameService.hasPlayerActed(playerId);
}

function readyToGo(c: GameplayInteractionController): string | null {
  const playerId = c.selectedPlayerId;
  if (c.isBusy || !playerId || getActiveOnlineMatch()?.mayAct() === false) return null;
  if (activationOver(c, playerId)) {
    c.dropFinish();
    stopPlan(c, playerId, "This player has already acted this turn.");
    return null;
  }
  const problem = planProblem(c);
  if (problem) c.eventBus.emit(GameEventNames.UI_Notification, problem);
  return problem ? null : playerId;
}

const THROWS = new Set<FinishKind>(["pass", "handoff", "bomb", "throwTeamMate"]);

async function runPlan(
  c: GameplayInteractionController,
  plan: RunningPlan
): Promise<void> {
  const { playerId, route, finish } = plan;
  if (c.undeclared && !(await declarePlanned(c, playerId))) return;
  if (route.length > 0 && !(await walkPlanned(c, plan))) return;
  if (!finish) return;
  if (risesFirst(c, playerId) && !(await standPlanned(c, playerId))) return;
  await finishPlanned(c, playerId, finish);
}

export async function goPlan(c: GameplayInteractionController): Promise<void> {
  const playerId = readyToGo(c);
  if (!playerId) return;
  const finish = currentFinish(c);
  const route = [...c.waypoints];
  c.dropFinish();
  c.jumpTargeting = false;
  c.routeHeld = route.length > 0 && finish !== null && THROWS.has(finish.kind);
  try {
    await runPlan(c, { playerId, route, finish });
  } finally {
    if (c.routeHeld) c.pitch.clearPath();
    c.routeHeld = false;
  }
}

export function clearPlan(c: GameplayInteractionController): void {
  const playerId = c.selectedPlayerId;
  if (c.isBusy || !playerId) return;
  if (c.undeclared && c.waypoints.length === 0 && !currentFinish(c)) {
    cancelAction(c);
    return;
  }
  c.jumpTargeting = false;
  if (currentFinish(c)) {
    c.dropFinish();
    c.clearRollPreviews();
    c.pitch.clearHover();
    c.pitch.clearPassVisualization();
  } else {
    c.clearWaypoints();
    c.clearRollPreviews();
    c.pitch.clearPath();
    refreshPlayerVisualization(c, playerId);
  }
  publishPlan(c);
}
