import { type BallId, ballAt, mayTakeBall, placeBall } from "../rules/balls";
import { souvenirModifier } from "../inducements/souvenirModifiers";
import { type Player, PlayerStatus } from "@/types/Player";
import { leavingMarker } from "../controllers/DodgeController";
import type { DodgeStep } from "../../types/gameEvents/match";
import { GameEventNames } from "../../types/events";
import { PickupOperation } from "../operations/PickupOperation";
import { BounceOperation } from "../operations/BounceOperation";
import { type ArmourFall } from "../operations/ArmourOperation";
import { type IGameService } from "@/services/interfaces/IGameService";
import { type FlowContext } from "../core/GameFlowManager";
import { steadyFootingSaves } from "../rules/steadyFooting";
import { scoresAt } from "../rules/frames";
import { opponentsOf, playerById, seatOf, teammatesOf } from "../seating";
import {
  withRerollOffer,
  foldTrigger,
  gatherParticipants,
  adjacentStanding,
  type DodgeDeclaredContext,
  type DodgeResolvedContext,
} from "../skills";
import { withDriveModifiers } from "../kickoff/driveEffects";
import {
  bananaSkinTeam,
  offerMeasure,
  trapdoorOpens,
} from "../inducements/matchInducements";
import { DesperateMeasure } from "../inducements/desperateMeasures";
import { isSecuringBall } from "../rules/secureBall";
import {
  awaitPresentation,
  nextPresentationId,
} from "../presentation/presentationGate";
import {
  type MovementDeps,
  type Square,
  diveIntoVacated,
  dropThroughTrapdoor,
  fallOver,
  finishIfSpent,
  heldInSquare,
  isBallAt,
  movementUsed,
  rollRush,
  standToMove,
} from "./movementShared";

import type { MoveStep } from "../../headless/protocol";
import {
  RECKLESS_CROSSING_TARGET,
  SAFE_CROSSING_EXTRA,
  crossingAt,
} from "../rules/barricades";

const SCORE_RUN_WAIT_MS = 3500;

type MoveEnd =
  | "walked"
  | "failed"
  | "heldFast"
  | "securedBall"
  | "fellThrough"
  | "slipped";

type PreparedMove =
  | {
      ok: true;
      player: Player;

      maView: Player;

      opponents: Player[];
    }
  | { ok: false; reason: string };

interface MoveRun {
  deps: MovementDeps;
  player: Player;
  maView: Player;
  context: FlowContext | undefined;
  gameService: IGameService | undefined;
  opponents: Player[];
  preUsed: number;
  stepsTaken: number;
  currentPos: Square;
  completedPath: Square[];
  ball: BallId | undefined;

  ballFrom: Square | null;
  ballJoinStep: number;

  dodge: DodgeStep | undefined;
  spill: boolean;
  shownSteps: number;
  shownFrom: Square;
}

export async function movePlayer(
  deps: MovementDeps,
  playerId: string,
  path: MoveStep[],
  context?: FlowContext
): Promise<void> {
  const prepared = prepareMove(deps, playerId, path);
  if (!prepared.ok) throw new Error(prepared.reason);
  const { player, maView } = prepared;
  const { eventBus, diceController } = deps;

  if (
    player.status === PlayerStatus.PRONE &&
    !(await standToMove(deps, player, maView))
  )
    return;

  const run = beginRoute(deps, prepared, context);
  const { gameService } = run;
  let end: MoveEnd = "walked";
  for (const move of path) {
    const step = { x: move.x, y: move.y };
    const crossing = crossingAt({
      from: run.currentPos,
      step: move,
      used: run.preUsed + run.stepsTaken,
      ma: maView.stats.MA,
    });
    const rush = run.preUsed + run.stepsTaken + 1 - maView.stats.MA;
    if (rush > 0) {
      showWalk(run);
      startStep(run, step);
      const check = await rollRush(deps, { player, rush }, gameService);
      if (
        !check.success &&
        !(await steadyFootingSaves(
          player,
          diceController,
          eventBus,
          gameService
        ))
      ) {
        end = fallOnRush(run, step);
        break;
      }
    }

    const marker = leavingMarker(run.currentPos, step, run.opponents);
    if (marker) {
      showWalk(run);
      const dodgeCtx = dodgeDeclaredContext(run, step);
      await foldTrigger(
        "onDodgeDeclared",
        gatherParticipants(player, undefined, [
          ...adjacentStanding(run.currentPos, run.opponents),
          ...adjacentStanding(step, run.opponents),
        ]),
        dodgeCtx
      );
      for (const t of dodgeCtx.triggers) {
        eventBus.emit(GameEventNames.SkillTriggered, t);
      }

      if (dodgeCtx.escapeCancelled) {
        end = "heldFast";
        break;
      }
      startStep(run, step);

      const rollDodge = () =>
        deps.dodgeController.attemptDodge(
          { player,to: step,opponents: run.opponents,modifiersOverride: dodgeCtx.modifiers }        );

      const dodgeResult = gameService
        ? await withRerollOffer(
            { gameService, eventBus },
            player,
            "dodge",
            rollDodge,
            {
              skillAllowed: dodgeCtx.skillRerollAllowed,
            }
          )
        : rollDodge();

      const resolvedCtx = dodgeResolvedContext(run, step, dodgeResult);
      await foldTrigger("onDodgeResolved", vacatedMarkers(run), resolvedCtx);

      if (resolvedCtx.success) {
        await foldTrigger("onDodgeSucceeded", vacatedMarkers(run), resolvedCtx);
      }
      for (const t of resolvedCtx.triggers) {
        eventBus.emit(GameEventNames.SkillTriggered, t);
      }

      run.dodge = { markerId: marker.id, failed: false };
      diveIntoVacated(eventBus, {
        diverId: resolvedCtx.proneInVacated,
        opponents: run.opponents,
        mover: player,
        vacated: run.currentPos,
        landing: step,
      });

      if (
        !resolvedCtx.success &&
        !(await steadyFootingSaves(
          player,
          diceController,
          eventBus,
          gameService
        ))
      ) {
        run.dodge.failed = true;
        end = fallOnDodge(run, step);
        break;
      }

      shadowFollow(run, resolvedCtx);
    }

    enterSquare(run, step);
    if (crossing === "safe") run.stepsTaken += SAFE_CROSSING_EXTRA;
    else if (crossing === "reckless") carryBallOver(run, step);
    if (crossing === "reckless" && !(await clearBarricade(run))) {
      end = fallOverBarricade(run);
      break;
    }

    if (trapdoorOpens(deps.state, diceController, player, step)) {
      end = "fellThrough";
      break;
    }

    const banana = bananaSkinOffer(run, step);
    if (
      banana &&
      (await offerMeasure(
        banana,
        banana.teamId,
        player.id,
        DesperateMeasure.DISCARDED_BANANA_SKIN,
        `${player.playerName} steps into your Tackle Zone — throw down the Discarded Banana Skin?`
      ))
    ) {
      end = slipOnBananaSkin(run, step);
      break;
    }

    let picked: "failed" | "secured" | undefined;
    const pickupContext = await pickupDue(run);
    if (pickupContext) {
      const pickupOp = new PickupOperation(playerId);
      await pickupOp.execute(pickupContext);
      picked = takeBall(run, pickupOp.success);
    }
    if (picked === "failed") {
      end = "failed";
      break;
    }

    if (await carryBall(run)) return;
    if (picked === "secured") {
      end = "securedBall";
      break;
    }
  }

  finishMove(run, end);
}

function prepareMove(
  deps: MovementDeps,
  playerId: string,
  path: MoveStep[]
): PreparedMove {
  const { state, eventBus } = deps;
  const player = playerById(deps.seating, playerId);
  if (!player) return { ok: false, reason: "Player not found!" };

  const maView = withDriveModifiers(player, state);

  if (heldInSquare(eventBus, player))
    return { ok: false, reason: "Cannot move" };

  const rivals = opponentsOf(deps.seating, player.teamId);
  const opponents = rivals.filter(
    (p) => p.status === PlayerStatus.ACTIVE && p.gridPosition
  );

  const result = deps.movementValidator.validatePath({ player: maView, path: [{ x: player.gridPosition!.x, y: player.gridPosition!.y }, ...path], opponents: rivals.filter((p) => p.gridPosition), teammates: teammatesOf(deps.seating, player.id), movementUsed: movementUsed(state, playerId) });
  if (!result.valid) {
    console.warn(`Invalid move attempted for player ${playerId}`);
    return { ok: false, reason: "Invalid Move" };
  }
  return {
    ok: true,
    player,
    maView,
    opponents,
  };
}

function beginRoute(
  deps: MovementDeps,
  prepared: Extract<PreparedMove, { ok: true }>,
  context: FlowContext | undefined
): MoveRun {
  const { player } = prepared;
  const currentPos = player.gridPosition!;
  const ball = ballAt(deps.state, currentPos);
  return {
    deps,
    player,
    maView: prepared.maView,
    context,
    gameService: context?.gameService,
    opponents: prepared.opponents,
    preUsed: movementUsed(deps.state, player.id),
    stepsTaken: 0,
    currentPos,
    completedPath: [],
    ball,
    ballFrom: ball === undefined ? null : { ...currentPos },
    ballJoinStep: 0,
    dodge: undefined,
    spill: false,
    shownSteps: 0,
    shownFrom: { ...currentPos },
  };
}

function walk(run: MoveRun, presentationId?: string) {
  const steps = run.completedPath.slice(run.shownSteps);

  const carried = run.ballFrom !== null && run.ballJoinStep <= run.shownSteps;
  const piece = {
    playerId: run.player.id,
    from: run.shownFrom,
    to: { ...run.currentPos },
    path: steps,
    ...(run.dodge && { dodge: run.dodge }),
    ...(run.spill && { spill: true as const }),
    ...(carried && { ballFrom: run.shownFrom, ballPath: steps }),
    ...(presentationId !== undefined && { presentationId }),
  };
  run.dodge = undefined;
  run.spill = false;
  run.shownSteps = run.completedPath.length;
  run.shownFrom = { ...run.currentPos };
  return piece;
}

function startStep(run: MoveRun, step: Square): void {
  run.deps.eventBus.emit(GameEventNames.PlayerStepStarted, { playerId: run.player.id, to: { ...step } });
}

function showWalk(run: MoveRun): void {
  if (run.completedPath.length > run.shownSteps)
    run.deps.eventBus.emit(GameEventNames.PlayerMoved, walk(run));
}

function fallInto(
  run: MoveRun,
  step: Square,
  fall: { reason: string; slip: ArmourFall }
): void {
  const { deps, player } = run;
  run.currentPos = step;
  player.gridPosition = run.currentPos;
  player.status = PlayerStatus.PRONE;
  fallOver(deps, {
    player,
    square: run.currentPos,
    carried: run.ball,
    context: run.context,
    ...fall,
  });
}

function fallOnRush(run: MoveRun, step: Square): MoveEnd {
  fallInto(run, step, { reason: "Failed Rush", slip: { cause: "rush" } });
  run.spill = true;
  run.stepsTaken++;
  run.completedPath.push(step);
  return "failed";
}

function carryBallOver(run: MoveRun, step: Square): void {
  if (run.ball === undefined) return;
  placeBall(run.deps.state, run.ball, step);
  run.deps.eventBus.emit(GameEventNames.BallPlaced, { ...step });
}

async function clearBarricade(run: MoveRun): Promise<boolean> {
  const { deps, player, gameService } = run;
  showWalk(run);
  const roll = () =>
    deps.diceController.rollSkillCheck({
      reason: "Reckless Barricade",
      target: RECKLESS_CROSSING_TARGET,
      modifier: 0,
      playerName: player.playerName,
    });
  const check = gameService
    ? await withRerollOffer(
        { gameService, eventBus: deps.eventBus },
        player,
        "barricade",
        roll
      )
    : roll();
  if (check.success) return true;
  return steadyFootingSaves(
    player,
    deps.diceController,
    deps.eventBus,
    gameService
  );
}

function fallOverBarricade(run: MoveRun): MoveEnd {
  fallInto(run, run.currentPos, {
    reason: "Fell over a Barricade",
    slip: { cause: "barricade" },
  });
  return "failed";
}

function triggerServices(
  run: MoveRun
): Pick<DodgeDeclaredContext, "decisions" | "flow" | "arbiter"> {
  const decisions = run.gameService?.getDecisionService();
  const arbiter = run.gameService?.getRerollArbiter();
  const flow = run.context?.flowManager;
  return {
    ...(decisions && { decisions }),
    ...(flow && { flow }),
    ...(arbiter && { arbiter }),
  };
}

function dodgeDeclaredContext(
  run: MoveRun,
  step: Square
): DodgeDeclaredContext {
  const { deps } = run;
  const markingPenalty = deps.dodgeController.calculateDodgeModifiers(
    step,
    run.opponents
  );
  return {
    player: run.player,
    from: { ...run.currentPos },
    to: { ...step },
    modifiers:
      markingPenalty +
      souvenirModifier(deps.state, run.player.id, "dodge"),
    markingPenalty,
    skillRerollAllowed: true,
    ...triggerServices(run),
    dice: deps.diceController,
    triggers: [],
  };
}

function dodgeResolvedContext(
  run: MoveRun,
  step: Square,
  dodgeResult: {
    roll: number;
    target: number;
    modifiers: number;
    success: boolean;
  }
): DodgeResolvedContext {
  return {
    player: run.player,
    from: { ...run.currentPos },
    to: { ...step },
    naturalRoll: dodgeResult.roll,
    target: dodgeResult.target,
    modifiers: dodgeResult.modifiers,
    success: dodgeResult.success,
    ...triggerServices(run),
    dice: run.deps.diceController,
    triggers: [],
  };
}

function vacatedMarkers(run: MoveRun): Player[] {
  return gatherParticipants(
    run.player,
    undefined,
    adjacentStanding(run.currentPos, run.opponents)
  );
}

function fallOnDodge(run: MoveRun, step: Square): MoveEnd {
  const vacatedSquare = { ...run.currentPos };
  fallInto(run, step, {
    slip: { cause: "dodge", vacatedSquare },
    reason: "Failed Dodge",
  });
  run.completedPath.push(step);
  return "failed";
}

function shadowFollow(run: MoveRun, resolvedCtx: DodgeResolvedContext): void {
  if (!resolvedCtx.followInto) return;
  const shadower = run.opponents.find((p) => p.id === resolvedCtx.followInto);
  if (!shadower?.gridPosition) return;
  const into = { ...resolvedCtx.from };
  const shadowerFrom = { ...shadower.gridPosition };
  shadower.gridPosition = { ...into };
  run.deps.eventBus.emit(GameEventNames.PlayerMoved, {
    playerId: shadower.id,
    from: shadowerFrom,
    to: { ...into },
    path: [shadowerFrom, { ...into }],
  });
}

function enterSquare(run: MoveRun, step: Square): void {
  run.stepsTaken++;
  run.currentPos = step;
  run.player.gridPosition = run.currentPos;
  run.completedPath.push(step);
}

function bananaSkinOffer(
  run: MoveRun,
  step: Square
): { gameService: IGameService; teamId: string } | undefined {
  const { gameService } = run;
  if (!gameService) return undefined;
  const teamId = bananaSkinTeam(run.deps.state, step, run.opponents);
  if (!teamId) return undefined;
  showWalk(run);
  return { gameService, teamId };
}

function slipOnBananaSkin(run: MoveRun, step: Square): MoveEnd {
  if (run.ball !== undefined) {
    placeBall(run.deps.state, run.ball, step);
    run.deps.eventBus.emit(GameEventNames.BallPlaced, { ...step });
  }
  return "slipped";
}

async function pickupDue(run: MoveRun): Promise<FlowContext | undefined> {
  const { context, deps } = run;
  const lying = ballAt(deps.state, run.currentPos);
  if (run.ball !== undefined || lying === undefined) return undefined;
  if (!mayTakeBall(deps.state, run.player, lying)) {
    await knockAside(run, lying);
    return undefined;
  }
  if (context) showWalk(run);
  return context;
}

function takeBall(
  run: MoveRun,
  success: boolean
): "failed" | "secured" | undefined {
  const { deps, currentPos } = run;
  if (!success) {
    run.ball = undefined;
    return "failed";
  }

  run.ball = deps.state.balls.find(
    ({ at }) => at?.x === currentPos.x && at.y === currentPos.y
  )?.id;
  if (run.ball === undefined) return undefined;

  placeBall(deps.state, run.ball, currentPos);
  run.ballFrom = { ...currentPos };
  run.ballJoinStep = run.completedPath.length;

  return isSecuringBall(deps.state, run.player.id) ? "secured" : undefined;
}

async function knockAside(run: MoveRun, other: BallId | undefined): Promise<void> {
  const { context, currentPos } = run;
  if (other === undefined || !context) return;
  showWalk(run);
  context.flowManager.add(new BounceOperation(currentPos, { ball: other, bounces: 1 }));
  await context.flowManager.whenIdle();
}

async function carryBall(run: MoveRun): Promise<boolean> {
  const { deps, player, currentPos } = run;
  const carried = run.ball;
  if (carried === undefined) return false;
  const lying = ballAt(deps.state, currentPos);
  placeBall(deps.state, carried, currentPos);
  await knockAside(run, lying === carried ? undefined : lying);
  deps.eventBus.emit(GameEventNames.BallPlaced, {
    x: currentPos.x,
    y: currentPos.y,
  });

  const { frame } = seatOf(deps.seating, player.teamId);
  if (!scoresAt(frame, currentPos)) return false;
  player.gridPosition = currentPos;
  deps.state.turn.movementUsed.set(player.id, run.preUsed + run.stepsTaken);
  if (deps.callbacks.scoreRun() === "continue") {
    await scoreAndWalkOn(run);
    return false;
  }

  const presentationId = nextPresentationId("score-run");
  deps.eventBus.emit(GameEventNames.PlayerMoved, walk(run, presentationId));
  await scoreRun(run, presentationId);
  return true;
}

async function scoreAndWalkOn(run: MoveRun): Promise<void> {
  const { deps, player, context } = run;
  showWalk(run);
  deps.callbacks.onTouchdown?.(player.teamId, player.id);
  if (context) await context.flowManager.whenIdle();
  run.ball = ballAt(deps.state, run.currentPos);
  if (run.ball === undefined) run.ballFrom = null;
}

async function scoreRun(run: MoveRun, presentationId: string): Promise<void> {
  const { deps, player, context } = run;
  if (context) {
    await awaitPresentation(
      deps.eventBus,
      context.delay,
      presentationId,
      SCORE_RUN_WAIT_MS + run.completedPath.length * 200
    );
  }
  deps.callbacks.onTouchdown?.(player.teamId, player.id);
}

function finishMove(run: MoveRun, end: MoveEnd): void {
  const { deps, player, currentPos } = run;
  player.gridPosition = currentPos;
  deps.state.turn.movementUsed.set(player.id, run.preUsed + run.stepsTaken);

  showWalk(run);

  if (end === "fellThrough") {
    dropThroughTrapdoor(
      deps,
      player,
      currentPos,
      run.ball,
      run.context?.flowManager
    );
    return;
  }
  if (end === "slipped") {
    player.status = PlayerStatus.PRONE;
    deps.eventBus.emit(GameEventNames.PlayerStatusChanged, player);
    if (isBallAt(deps.state, currentPos)) {
      run.context?.flowManager?.add(new BounceOperation(currentPos), true);
    }
    if (run.ball === undefined) {
      deps.callbacks.onActivationFinished(player.id);
    } else {
      deps.callbacks.onTurnover("Slipped on a Banana Skin");
    }
    return;
  }

  if (end === "heldFast")
    deps.eventBus.emit(GameEventNames.PlayerStepHeld, { playerId: player.id });
  if (end === "heldFast" || end === "securedBall") {
    deps.callbacks.onActivationFinished(player.id);
    return;
  }
  finishIfSpent(deps, player);
}
