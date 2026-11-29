import { activeRules } from "@/game/variants/activeMatch";
import { groundBall } from "@/game/rules/balls";
import { GameOperation } from "../core/GameOperation";
import { GameEventNames } from "../../types/events";
import { GamePhase } from "../../types/GameState";
import { PlayerStatus, type Player } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { type FlowContext } from "../core/GameFlowManager";
import { type Square } from "../variants/pitchLayouts";
import { landingAt } from "../rules/pitchSquares";
import { dropIntoSewerPit } from "../rules/playerLocation";
import { withRerollOffer } from "../skills";
import { moveAllowance } from "../skills/movement";
import { rushModifier } from "../inducements/matchInducements";
import { withDriveModifiers } from "../kickoff/driveEffects";
import { ArmourOperation } from "./ArmourOperation";
import { InjuryOperation } from "./InjuryOperation";
import { BounceOperation } from "./BounceOperation";
import { CrowdInjuryOperation } from "./CrowdInjuryOperation";
import { steadyFootingSaves } from "../rules/steadyFooting";
import { DIRS, templateOffset, toCardinalIndex } from "./throwInTemplate";

export interface BallAndChainSquare {
  fanaticId: string;

  fallsOver: boolean;

  pushedDownId?: string;
}

interface Lurch {
  from: Square;
  to: Square;
  square: BallAndChainSquare;
}

export class BallAndChainOperation extends GameOperation {
  public readonly name = "BallAndChainOperation";

  private fanaticId: string;
  private facingX: number;
  private facingY: number;
  constructor(fanaticId: string, facingX: number, facingY: number) {
    super();
    this.fanaticId = fanaticId;
    this.facingX = facingX;
    this.facingY = facingY;
  }

  async execute(context: FlowContext): Promise<void> {
    const gameService = context.gameService;
    const eventBus = context.eventBus;
    const dice = gameService.getDiceController();

    const fanatic = gameService.getPlayerById(this.fanaticId);
    if (!fanatic?.gridPosition) return;
    if (gameService.isTurnoverInProgress()) return;
    const active = gameService.getState().activePlayer;
    if (active?.id !== fanatic.id || active.action !== "ballAndChain") return;
    if (fanatic.status !== PlayerStatus.ACTIVE) {
      eventBus.emit(
        GameEventNames.UI_Notification,
        "The Fanatic must be Standing!"
      );
      return;
    }
    if (!hasSkill(fanatic.skills, SkillType.BALL_AND_CHAIN)) return;

    const moved = gameService.getMovementUsed(fanatic.id);
    const effective = withDriveModifiers(fanatic, gameService.getState());
    if (moved >= moveAllowance(effective)) return;
    if (moved === 0) {
      eventBus.emit(
        GameEventNames.UI_Notification,
        `${fanatic.playerName} swings the ball and chain!`
      );
      eventBus.emit(GameEventNames.SkillTriggered, {
        playerId: fanatic.id,
        skill: SkillType.BALL_AND_CHAIN,
        effect: "Ball & Chain Special Action",
      });
    }
    gameService.commitAction(fanatic.id);
    gameService.getState().turn.movementUsed.set(fanatic.id, moved + 1);

    let rushFailed = false;
    if (moved + 1 > effective.stats.MA) {
      const check = await withRerollOffer(
        { gameService, eventBus },
        fanatic,
        "rush",
        () =>
          dice.rollSkillCheck(
            { reason: "Rush",target: activeRules().rushTarget,modifier: rushModifier(gameService.getState(),fanatic),playerName: fanatic.playerName }          )
      );
      rushFailed = !check.success;
    }

    await context.delay(400);

    const facing = toCardinalIndex(this.facingX, this.facingY);
    const roll = dice.rollD6("Ball & Chain Deviation", fanatic.teamId);
    const offset = templateOffset(roll);
    const dir = DIRS[(facing + offset + 8) % 8];
    if (!dir)
      throw new Error(`No Ball & Chain direction for facing ${String(facing)}`);
    const from = { ...fanatic.gridPosition };
    const lurch: Lurch = {
      from,
      to: { x: from.x + dir.x, y: from.y + dir.y },
      square: { fanaticId: fanatic.id, fallsOver: rushFailed },
    };
    switch (landingAt(lurch.to)) {
      case "crowd":
        intoTheCrowd(context, fanatic, lurch);
        return;
      case "wall":
        intoTheWall(context, fanatic, lurch);
        return;
      case "pit":
        intoThePit(context, fanatic, lurch);
        return;
      case "pitch":
        await ontoThePitch(context, fanatic, lurch);
    }
  }
}

function intoTheCrowd(context: FlowContext, fanatic: Player, lurch: Lurch): void {
  const { eventBus, flowManager } = context;
  eventBus.emit(
    GameEventNames.UI_Notification,
    `${fanatic.playerName} lurches off the pitch!`
  );
  delete fanatic.gridPosition;
  eventBus.emit(GameEventNames.PlayerPushedIntoCrowd, {
    playerId: fanatic.id,
    exitSquare: lurch.from,
  });
  flowManager.add(
    new CrowdInjuryOperation(fanatic.id, lurch.from, { isTurnover: true }),
    true
  );
  flowManager.add(new FinishBallAndChainSquare(lurch.square));
}

function intoTheWall(context: FlowContext, fanatic: Player, lurch: Lurch): void {
  const fell =
    context.gameService
      .getDiceController()
      .rollD6("Ball & Chain into the Wall", fanatic.teamId) >= 4;
  context.eventBus.emit(GameEventNames.PlayerPushedIntoWall, {
    playerId: fanatic.id,
    square: { ...lurch.from },
    wall: { ...lurch.to },
    fell,
  });
  context.flowManager.add(
    new FinishBallAndChainSquare({
      ...lurch.square,
      fallsOver: lurch.square.fallsOver || fell,
    })
  );
}

function intoThePit(context: FlowContext, fanatic: Player, lurch: Lurch): void {
  dropIntoSewerPit(fanatic, { from: lurch.from, pit: lurch.to }, context.eventBus);
  context.gameService.triggerTurnover("Fell into a Sewer Pit");
  context.flowManager.add(new FinishBallAndChainSquare(lurch.square));
}

async function ontoThePitch(
  context: FlowContext,
  fanatic: Player,
  { to, square }: Lurch
): Promise<void> {
  const { gameService, eventBus } = context;
  const occupant = gameService.getPlayerAt(to.x, to.y);
  if (occupant?.status === PlayerStatus.ACTIVE) {
    eventBus.emit(
      GameEventNames.UI_Notification,
      `${fanatic.playerName} smashes into ${occupant.playerName}!`
    );
    await gameService.ballAndChainCollision(square, occupant.id);
    return;
  }
  if (occupant) {
    await gameService.ballAndChainCollision(
      { ...square, pushedDownId: occupant.id },
      occupant.id
    );
    return;
  }
  await moveBallAndChain(context, fanatic, to);
  context.flowManager.add(new FinishBallAndChainSquare(square));
}

export class FinishBallAndChainSquare extends GameOperation {
  public readonly name = "FinishBallAndChainSquare";

  private square: BallAndChainSquare;
  constructor(square: BallAndChainSquare) {
    super();
    this.square = square;
  }

  async execute(context: FlowContext): Promise<void> {
    const gameService = context.gameService;
    const { eventBus, flowManager } = context;
    const fanatic = gameService.getPlayerById(this.square.fanaticId);
    if (!fanatic) return;

    const pushed = this.square.pushedDownId
      ? gameService.getPlayerById(this.square.pushedDownId)
      : undefined;
    if (pushed?.gridPosition) {
      await flowManager.runToRest(
        new ArmourOperation(pushed.id, fanatic.id, undefined, "block")
      );
    }

    if (gameService.getPhase() !== GamePhase.PLAY) return;

    const standing = () =>
      !!fanatic.gridPosition && fanatic.status === PlayerStatus.ACTIVE;

    if (
      this.square.fallsOver &&
      standing() &&
      !(await steadyFootingSaves(
        fanatic,
        gameService.getDiceController(),
        eventBus,
        gameService
      ))
    ) {
      eventBus.emit(
        GameEventNames.UI_Notification,
        `${fanatic.playerName} falls over!`
      );
      fanatic.status = PlayerStatus.PRONE;
      eventBus.emit(GameEventNames.PlayerKnockedDown, { playerId: fanatic.id });
      eventBus.emit(GameEventNames.PlayerStatusChanged, fanatic);
      await flowManager.runToRest(
        new InjuryOperation(fanatic.id, { stunnedIsKnockedOut: true })
      );
      gameService.triggerTurnover("Ball & Chain fell over");
    }

    const left =
      moveAllowance(withDriveModifiers(fanatic, gameService.getState())) -
      gameService.getMovementUsed(fanatic.id);
    if (standing() && left > 0 && !gameService.isTurnoverInProgress()) {
      eventBus.emit(GameEventNames.PlayerMovedInAction, {
        playerId: fanatic.id,
      });
      eventBus.emit(GameEventNames.UI_ResumeBallAndChain, {
        playerId: fanatic.id,
      });
      return;
    }
    gameService.finishActivation(fanatic.id);
  }
}

export async function moveBallAndChain(
  context: FlowContext,
  fanatic: Player,
  to: { x: number; y: number }
): Promise<void> {
  const from = fanatic.gridPosition;
  if (!from) return;
  fanatic.gridPosition = { ...to };
  context.eventBus.emit(GameEventNames.PlayerMoved, {
    playerId: fanatic.id,
    from: { ...from },
    to: { ...to },
    path: [{ ...to }],
  });
  const ball = groundBall(context.gameService.getState());
  if (ball?.x === to.x && ball.y === to.y) {
    await context.flowManager.runToRest(new BounceOperation({ ...to }));
  }
}

