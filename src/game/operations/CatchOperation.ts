import { waitForDice } from "../presentation/diceWatch";
import { souvenirModifier } from "../inducements/souvenirModifiers";
import { GameOperation } from "../core/GameOperation";
import { GameEventNames } from "../../types/events";
import { type FlowContext } from "../core/GameFlowManager";
import { type Player, hasTackleZone } from "../../types/Player";
import { BounceOperation } from "./BounceOperation";
import { type BallId, mayTakeBall, restingBall } from "../rules/balls";
import { AgilityTestOperation } from "./AgilityTestOperation";
import { catchModifier } from "../kickoff/ballConditions";
import {
  foldTrigger,
  gatherParticipants,
  adjacentStanding,
  playersWithin,
  type CatchContext,
} from "../skills";

type CatchOrigin = "pass" | "handoff" | "throw-in" | "kick-off" | "bounce";

export async function catchRoll(
  context: FlowContext,
  player: Player,
  options: {
    origin?: CatchOrigin;
    isPassTarget?: boolean;
    divingCatch?: boolean;

    setPiece?: boolean;
  }
): Promise<boolean> {
  const { gameService, eventBus, flowManager } = context;
  if (!player.gridPosition || !hasTackleZone(player)) return false;

  const catchController = gameService.getCatchController();
  const opponents = gameService.getOpponents(player.teamId);
  const marking = catchController.countMarkingOpponents(
    player.gridPosition,
    opponents
  );

  const modifiers =
    catchController.calculateModifiers(
      { position: player.gridPosition,opponents,isBounce: options.origin==="bounce",isThrowIn: options.origin==="throw-in" }    ) + catchModifier(gameService.getState()) +
    souvenirModifier(gameService.getState(), player.id, "catch");

  const catchCtx: CatchContext = {
    player,
    marking,
    modifiers,
    ...(options.origin !== undefined && { origin: options.origin }),
    ...(options.isPassTarget !== undefined && { isPassTarget: options.isPassTarget }),
    ...(options.divingCatch !== undefined && { divingCatch: options.divingCatch }),
    decisions: gameService.getDecisionService(),
    flow: flowManager,
    arbiter: gameService.getRerollArbiter(),
    triggers: [],
  };
  await foldTrigger(
    "onCatch",
    gatherParticipants(player, undefined, [
      ...adjacentStanding(player.gridPosition, opponents),

      ...playersWithin(player.gridPosition, opponents, 3),
    ]),
    catchCtx
  );
  for (const t of catchCtx.triggers) {
    eventBus.emit(GameEventNames.SkillTriggered, t);
  }
  if (catchCtx.autoFail) return false;

  const agilityTest = new AgilityTestOperation(
    player.id,
    "Catch",
    options.setPiece ? 2 : player.stats.AG,
    options.setPiece ? 0 : catchCtx.modifiers,
    undefined,
    "catch"
  );
  await agilityTest.execute(context);
  return agilityTest.success;
}

export class CatchOperation extends GameOperation {
  public readonly name = "CatchOperation";

  private playerId: string;
  private options: {
    origin?: CatchOrigin;
    isPassTarget?: boolean;
    divingCatch?: boolean;
    landingPosition?: { x: number; y: number };

    kickoff?: boolean;
    ball?: BallId;
  };
  private pass: ({
    passerId: string;
    passerTeamId: string;
    accurate: boolean;
    action: "pass" | "handoff";

    setPiece?: boolean;
  }) | undefined;
  constructor(
    playerId: string,
    options: {
      origin?: CatchOrigin;
      isPassTarget?: boolean;
      divingCatch?: boolean;
      landingPosition?: { x: number; y: number };

      kickoff?: boolean;
      ball?: BallId;
    } = {},
    pass?: {
      passerId: string;
      passerTeamId: string;
      accurate: boolean;
      action: "pass" | "handoff";

      setPiece?: boolean;
    }
  ) {
    super();
    this.playerId = playerId;
    this.options = options;
    this.pass = pass;
  }

  private looseBall(
    context: FlowContext,
    player: Player
  ): { kickoff: boolean; ball: BallId } {
    const at = this.options.landingPosition ?? player.gridPosition;
    return {
      kickoff: !!this.options.kickoff,
      ball: this.options.ball ?? restingBall(context.gameService.getState(), at),
    };
  }

  private mayCatch(context: FlowContext, player: Player): boolean {
    const { ball } = this.options;
    const state = context.gameService.getState();
    return (
      hasTackleZone(player) &&
      (ball === undefined || mayTakeBall(state, player, ball))
    );
  }

  private bounceOn(
    context: FlowContext,
    player: Player,
    at: { x: number; y: number }
  ): BounceOperation {
    return new BounceOperation(
      this.options.landingPosition ?? at,
      this.looseBall(context, player)
    );
  }

  private rollCatch(context: FlowContext, player: Player): Promise<boolean> {
    return catchRoll(context, player, {
      ...this.options,
      setPiece: !!this.pass?.setPiece && player.teamId === this.pass.passerTeamId,
    });
  }

  async execute(context: FlowContext): Promise<void> {
    const { gameService, eventBus, flowManager } = context;

    const player = gameService.getPlayerById(this.playerId);
    if (!player?.gridPosition) return;

    if (!this.mayCatch(context, player)) {
      console.log(
        `[CatchOperation] Player ${player.playerName} has no Tackle Zone or holds the other ball and cannot catch. Bouncing.`
      );
      flowManager.add(this.bounceOn(context, player, player.gridPosition), true);
      return;
    }

    if (await this.rollCatch(context, player)) {
      const isPass = this.pass?.action === "pass";
      if (isPass) await waitForDice(context);
      if (this.options.divingCatch || isPass) {
        gameService.placeBall(
          this.looseBall(context, player).ball,
          player.gridPosition
        );
      }

      eventBus.emit(GameEventNames.UI_Notification, "Catch Successful!");
      eventBus.emit(GameEventNames.CatchSucceeded, {
        playerId: player.id,
        position: { ...player.gridPosition },
      });
      if (
        this.pass?.accurate &&
        player.teamId === this.pass.passerTeamId &&
        player.id !== this.pass.passerId
      ) {
        eventBus.emit(GameEventNames.PassCompleted, {
          playerId: this.pass.passerId,
          catcherId: player.id,
          action: this.pass.action,
          position: { ...player.gridPosition },
        });
      }

      gameService.checkForTouchdown(this.playerId);
    } else {
      eventBus.emit(GameEventNames.UI_Notification, "Catch Failed!");

      flowManager.add(this.bounceOn(context, player, player.gridPosition), true);
    }
  }
}
