import { type BallId, ballAt, markStray, placeBall } from "../rules/balls";
import {
  type Player,
  PlayerCondition,
  addCondition,
  hasCondition,
} from "@/types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { type BlockResultType } from "../../services/BlockResolutionService";
import { GameEventNames } from "../../types/events";
import { ArmourOperation } from "../operations/ArmourOperation.js";
import { BounceOperation, dropFrom } from "../operations/BounceOperation";
import { type CrowdFall, CrowdInjuryOperation } from "../operations/CrowdInjuryOperation";
import { trapdoorOpens } from "../inducements/matchInducements";
import { barricadeBetween, pushLandingAt } from "../rules/pitchSquares";
import { dropIntoSewerPit } from "../rules/playerLocation";
import { activeRules } from "../variants/activeMatch";
import { type PushContext, foldTrigger } from "../skills";
import {
  FallIntoPitOperation,
  FinishBlockOperation,
  FrenzyOperation,
} from "./BlockOperations";
import { InOrderOperation } from "../operations/InOrderOperation";
import { BlockActivation } from "./BlockActivation";
import { type GameOperation } from "../core/GameOperation";
import {
  type ChainLanding,
  type PushChain,
  type PushLink,
  type PushedTarget,
  type LandedPush,
  type FollowUpStep,
  type HeldPush,
  type Square,
  afterPush,
  followUpStep,
  isPow,
} from "./pushChain";


export abstract class BlockPushChain extends BlockActivation {
  protected chain: PushChain | null = null;
  private heldKnockDown: { attackerId: string; settle: () => void } | null = null;
  private heldPush: HeldPush | null = null;

  private later(step: () => void): void {
    if (this.heldPush) this.heldPush.steps.push(step);
    else step();
  }

  private queue(operation: GameOperation, next = false): void {
    this.later(() => this.flow()?.add(operation, next));
  }

  public awaitsChoice(): boolean {
    return (
      this.pendingBlockRoll !== null ||
      this.chain !== null ||
      this.heldKnockDown !== null
    );
  }

  private awaitingFollowUp(): { awaitsFollowUp?: true } {
    return this.heldPush?.step === "asked" ? { awaitsFollowUp: true } : {};
  }

  public releaseHeldKnockDown(attackerId: string, finish: () => void): boolean {
    const held = this.heldKnockDown;
    if (held?.attackerId !== attackerId) return false;
    this.heldKnockDown = null;
    held.settle();
    void Promise.resolve(this.flow()?.whenIdle()).then(finish);
    return true;
  }

  protected async beginPush(
    attacker: Player,
    defender: Player,
    resultType: BlockResultType,
    knockDownDefender: boolean
  ): Promise<void> {
    const pushCtx: PushContext = {
      attacker,
      pushed: defender,
      resultType,
      knockDownDefender,
      isBlitz: this.isBlitzBlock(attacker),
      pushedHasBall: this.isOnBall(defender),
      blockerIgnoresReactions: false,
      refused: false,
      preventFollowUp: false,
      stripBall: false,
      eyeGouge: false,
      grabPush: false,
      sideStepPush: false,
      sideStepChoice: this.sideStepChoice(attacker.gridPosition, defender),
      forceFollowUp: false,
      ...this.triggerServices(),
      triggers: [],
    };
    this.constrainPush(pushCtx);
    await foldTrigger(
      "onPush",
      this.blockParticipants(attacker, defender),
      pushCtx
    );
    this.announce(pushCtx.triggers);

    const frenzyFollowUp =
      hasSkill(attacker.skills, SkillType.FRENZY) &&
      this.multipleBlockState?.attackerId !== attacker.id &&
      !pushCtx.preventFollowUp;
    const frenzy = frenzyFollowUp && this.frenzyExtraFor !== attacker.id;
    if (frenzyFollowUp) {
      pushCtx.forceFollowUp = true;
    }

    if (pushCtx.refused) {
      this.resolveRefusedPush(attacker, defender, knockDownDefender, frenzy);
      return;
    }

    this.chain = {
      attackerId: attacker.id,
      resultType,
      knockDownDefender,
      preventFollowUp: pushCtx.preventFollowUp,
      stripBall: pushCtx.stripBall,
      eyeGouge: pushCtx.eyeGouge,
      grabPush: pushCtx.grabPush,
      sideStepPush: pushCtx.sideStepPush,
      forceFollowUp: pushCtx.forceFollowUp,
      frenzy,
      blockerIgnoresReactions: pushCtx.blockerIgnoresReactions,
      links: [],
    };
    this.requestPushDecision(this.chain, attacker.gridPosition!, defender);
  }

  private constrainPush(pushCtx: PushContext): void {
    const { attacker, pushed: defender } = pushCtx;

    if (hasCondition(defender, PlayerCondition.ROOTED)) {
      pushCtx.refused = true;
      this.announce([
        {
          playerId: defender.id,
          skill: SkillType.TAKE_ROOT,
          effect: "Rooted: cannot be pushed back",
        },
      ]);
    }

    if (hasCondition(attacker, PlayerCondition.ROOTED)) {
      pushCtx.preventFollowUp = true;
    }
    if (this.multipleBlockState?.attackerId === attacker.id) {
      pushCtx.preventFollowUp = true;
      pushCtx.forceFollowUp = false;
    }

    if (!this.isBallAndChain(attacker)) {
      return;
    }

    pushCtx.preventFollowUp = false;
    pushCtx.forceFollowUp = true;
  }

  private resolveRefusedPush(
    attacker: Player,
    defender: Player,
    knockDownDefender: boolean,
    frenzy: boolean
  ): void {
    const flowManager = this.callbacks.getFlowManager?.();

    if (knockDownDefender) {
      this.knockDownOnSquare(attacker.id, defender, { after: this.dropOn(defender.gridPosition) });
    }

    if (frenzy && !knockDownDefender && flowManager) {
      flowManager.add(
        new FrenzyOperation(this, attacker.id, defender.id, null, true)
      );
      return;
    }

    flowManager?.add(new FinishBlockOperation(attacker.id));
  }

  public async startBallAndChainPush(
    attackerId: string,
    pushedId: string
  ): Promise<void> {
    const attacker = this.getPlayerById(attackerId);
    const pushed = this.getPlayerById(pushedId);
    if (!attacker?.gridPosition || !pushed?.gridPosition) return;
    this.chain = {
      attackerId,
      resultType: "push",
      knockDownDefender: false,
      forceFollowUp: true,
      links: [],
    };
    this.requestPushDecision(this.chain, attacker.gridPosition, pushed);
  }

  private requestPushDecision(
    chain: PushChain,
    pusherPos: Square,
    pushed: Player
  ): void {
    const isOccupied = (x: number, y: number) =>
      this.getPlayerAt(x, y) !== undefined;

    const grabApplies = !!chain.grabPush && chain.links.length === 0;
    const anyAdjacent =
      grabApplies || chain.sideStepPush
        ? this.blockResolutionService.getGrabPushOptions(
            pushed.gridPosition!,
            isOccupied
          )
        : [];

    const { options, tier } =
      anyAdjacent.length > 0
        ? { options: anyAdjacent, tier: "open" as const }
        : this.blockResolutionService.getPushOptions(
            pusherPos,
            pushed.gridPosition!,
            isOccupied
          );

    const sideStepApplies = !!chain.sideStepPush && anyAdjacent.length > 0;
    const attacker = this.getPlayerById(chain.attackerId);

    if (anyAdjacent.length > 0) {
      this.announceOpenPush(sideStepApplies ? pushed : attacker, {
        sideStep: sideStepApplies,
      });
    }

    const chooserTeamId = sideStepApplies ? pushed.teamId : attacker?.teamId;
    this.eventBus.emit(GameEventNames.UI_SelectPushDirection, {
      defenderId: pushed.id,
      validDirections: options,
      canFollowUp:
        this.blockResolutionService.allowsFollowUp(chain.resultType) &&
        !chain.preventFollowUp,
      resultType: chain.resultType,
      afterPush: afterPush(chain),
      attackerId: chain.attackerId,
      ...(chooserTeamId !== undefined && { chooserTeamId }),
      pushTier: tier,
    });
  }

  private announceOpenPush(
    holder: Player | undefined,
    { sideStep }: { sideStep: boolean }
  ): void {
    if (!holder) return;
    const skill = sideStep ? SkillType.SIDESTEP : SkillType.GRAB;
    this.eventBus.emit(GameEventNames.SkillTriggered, {
      playerId: holder.id,
      skill,
      effect: `${skill}: this push is offered among all open adjacent squares, not just the usual three`,
    });
  }

  public async executePush(
    attackerId: string,
    defenderId: string,
    direction: Square,
    resultType: string,
    followUp: boolean
  ): Promise<void> {
    const defender = this.getPlayerById(defenderId);
    if (!defender?.gridPosition) return;

    if (!this.chain) {
      this.chain = {
        attackerId,
        resultType: resultType as BlockResultType,
        knockDownDefender: isPow(resultType),
        links: [],
      };
    }

    const from = { ...defender.gridPosition };
    if (pushLandingAt(from, direction) !== "pitch") {
      this.pushOffThePitch(this.chain, defender, {
        from,
        direction,
        followUp,
      });
      return;
    }

    this.chain.links.push({ playerId: defenderId, from, to: direction });

    const occupant = this.getPlayerAt(direction.x, direction.y);
    if (occupant && occupant.id !== defenderId) {
      const reaction = await this.foldChainPush(occupant, from);
      if (!this.chain) return;
      if (reaction.refused) {
        this.refuseChain();
        return;
      }
      this.chain.sideStepPush = reaction.sideStepPush;
      this.requestPushDecision(this.chain, from, occupant);
      return;
    }

    this.applyChain(followUp);
  }

  private sideStepChoice(pusherPos: Square | undefined, pushed: Player): boolean {
    if (!pusherPos || !pushed.gridPosition) return false;
    return this.blockResolutionService.sideStepChangesPush(
      pusherPos,
      pushed.gridPosition,
      (x, y) => this.getPlayerAt(x, y) !== undefined
    );
  }

  private async foldChainPush(
    pushed: Player,
    pusherPos: Square
  ): Promise<Pick<PushContext, "refused" | "sideStepPush">> {
    const chain = this.chain!;
    const attacker = this.getPlayerById(chain.attackerId)!;
    const ctx: PushContext = {
      attacker,
      pushed,
      resultType: chain.resultType,
      isBlitz: this.isBlitzBlock(attacker),
      pushedHasBall: this.isOnBall(pushed),
      blockerIgnoresReactions: !!chain.blockerIgnoresReactions,
      chainPush: true,
      refused: false,
      preventFollowUp: false,
      stripBall: false,
      eyeGouge: false,
      grabPush: false,
      sideStepPush: false,
      sideStepChoice: this.sideStepChoice(pusherPos, pushed),
      forceFollowUp: false,
      ...this.triggerServices(),
      triggers: [],
    };
    await foldTrigger("onPush", [pushed], ctx);
    this.announce(ctx.triggers);
    return ctx;
  }

  private refuseChain(): void {
    const chain = this.chain!;
    this.chain = null;
    const attacker = this.getPlayerById(chain.attackerId);
    const defender = this.getPlayerById(chain.links[0]?.playerId ?? "");
    if (!attacker || !defender) return;
    this.resolveRefusedPush(
      attacker,
      defender,
      chain.knockDownDefender ?? isPow(chain.resultType),
      !!chain.frenzy
    );
  }

  private applyChain(followUp: boolean): void {
    const chain = this.chain;
    if (!chain) return;
    this.chain = null;
    const knockDownDefender =
      chain.knockDownDefender ?? isPow(chain.resultType);

    const first = chain.links[0];
    if (!first) return;
    const target = this.getPlayerById(first.playerId);
    if (chain.eyeGouge && target) this.eyeGouge(chain.attackerId, target);
    if (first.pit && knockDownDefender && target) {
      this.knockIntoPit(chain, target, {
        from: first.from,
        pit: first.pit,
      });
      return;
    }

    const { to } = first;
    if (to === null) {
      const { settle } = this.landHolding(chain, { knockDownDefender, step: this.crowdSurfStep(chain) });
      this.followUpCrowdSurf(chain, first.from, settle);
      return;
    }
    const { settle } = this.landHolding(chain, {
      knockDownDefender,
      step: followUpStep(chain, followUp),
      then: (landing) => {
        this.settlePushedTarget(chain, { first, to, knockDownDefender, landing });
      },
    });
    this.endPushedBlock(chain, first, { targetStanding: !knockDownDefender, settle });
  }

  private landHolding(
    chain: PushChain,
    { knockDownDefender, step, then }: {
      knockDownDefender: boolean;
      step: FollowUpStep;
      then?: (landing: ChainLanding) => void;
    }
  ): { settle: () => void } {
    const held: HeldPush = { step, steps: [] };
    this.heldPush = step === "none" ? null : held;
    const landing = this.landLinks(chain, { knockDownDefender, asked: step === "asked" });
    this.heldPush = null;
    const settle = () => {
      for (const release of held.steps) release();
      then?.(landing);
    };
    if (step === "asked") this.heldKnockDown = { attackerId: chain.attackerId, settle };
    else if (step === "none") settle();
    return { settle };
  }

  private knockIntoPit(
    chain: PushChain,
    player: Player,
    fall: { from: Square; pit: Square }
  ): void {
    this.knockDownOnSquare(chain.attackerId, player, {
      after: [...this.dropOn(fall.from), new FallIntoPitOperation(player.id, fall)],
    });
    this.followUpCrowdSurf(chain, fall.from, () => undefined);
  }

  private eyeGouge(attackerId: string, target: Player): void {
    addCondition(target, PlayerCondition.EYE_GOUGED);
    this.announce([
      {
        playerId: attackerId,
        skill: SkillType.EYE_GOUGE,
        effect: `Eye Gouge: ${target.playerName} cannot assist until next activated`,
      },
    ]);
  }

  private landLinks(
    chain: PushChain,
    {
      knockDownDefender,
      asked,
    }: { knockDownDefender: boolean; asked: boolean }
  ): ChainLanding {
    const landing: ChainLanding = {
      pushedBy: chain.attackerId,
      fellThrough: new Set(),
      landedOnLooseBall: new Set(),
      strayBall: undefined,
    };
    for (let i = chain.links.length - 1; i >= 0; i--) {
      const link = chain.links[i];
      const player = link && this.getPlayerById(link.playerId);
      if (!link || !player) continue;
      const isOriginalDefender = i === 0;
      this.landLink(link, player, landing, {
        falls: isOriginalDefender && knockDownDefender,
        blocked: isOriginalDefender,
        ...(isOriginalDefender && asked && {
              followUpData: {
                attackerId: chain.attackerId,
                targetSquare: link.from,
              },
            }),
      });
    }
    return landing;
  }

  private landLink(
    link: PushLink,
    player: Player,
    landing: ChainLanding,
    {
      falls,
      blocked,
      followUpData,
    }: {
      falls: boolean;
      blocked: boolean;
      followUpData?: { attackerId: string; targetSquare: Square };
    }
  ): void {
    if (link.to === null) {
      this.leaveThePitch(link, player, { by: landing.pushedBy, blocked });
      return;
    }
    const to = link.to;
    player.gridPosition = { ...to };
    const resting = ballAt(this.state, to);
    const carriedBall = this.carryBall(link.from, to);

    const onLooseBall = !carriedBall && this.ballAt(to);
    if (onLooseBall) landing.landedOnLooseBall.add(link.playerId);
    if (onLooseBall && !falls) this.queue(new BounceOperation(to), true);
    this.eventBus.emit(GameEventNames.PlayerMoved, {
      playerId: link.playerId,
      from: link.from,
      to,
      path: [link.from, to],
      ...(carriedBall && { ballFrom: link.from, ballPath: [link.from, to] }),
      pushed: { by: landing.pushedBy, blocked },
      ...(followUpData && { followUpData }),
      ...this.awaitingFollowUp(),
    });
    this.later(() => {
      this.afterLanding(player, landing, { to, carriedBall, onLooseBall, falls, resting });
    });
  }

  private afterLanding(
    player: Player,
    landing: ChainLanding,
    { to, carriedBall, onLooseBall, falls, resting }: LandedPush
  ): void {
    if (this.fallThroughTrapdoor(player, to, { carriedBall, bounceLooseBall: onLooseBall && falls })) {
      landing.fellThrough.add(player.id);
      return;
    }
    if (carriedBall) this.knockStrayBall(landing, to, { resting, falls });
    if (!falls && !onLooseBall) this.flow()?.context.gameService.checkForTouchdown(player.id);
  }

  private knockStrayBall(
    landing: ChainLanding,
    to: Square,
    { resting, falls }: { resting: BallId | undefined; falls: boolean }
  ): void {
    if (falls) landing.strayBall = resting;
    else this.bounceStrayBall(to, resting);
  }

  private bounceStrayBall(to: Square, ball: BallId | undefined): void {
    if (ball === undefined) return;
    this.queue(new BounceOperation(to, { ball }), true);
  }

  private pushIntoCrowd(
    player: Player,
    { exitSquare, into }: { exitSquare: Square; into: Square },
    pushed: { by: string; blocked: boolean }
  ): void {
    delete player.gridPosition;
    const ball = ballAt(this.state, exitSquare);
    if (ball !== undefined) placeBall(this.state, ball, null);
    this.eventBus.emit(GameEventNames.PlayerPushedIntoCrowd, {
      playerId: player.id,
      exitSquare,
      into,
      pushed,
      ...this.awaitingFollowUp(),
    });
    this.queueCrowdInjury(player, exitSquare, { pushedBy: pushed.by, carriedBall: ball !== undefined, ...(ball !== undefined && { ball }) });
  }

  private pushOffThePitch(
    chain: PushChain,
    pushed: Player,
    {
      from,
      direction,
      followUp,
    }: { from: Square; direction: Square; followUp: boolean }
  ): void {
    const landing = pushLandingAt(from, direction);
    if (landing === "wall") {
      this.pushIntoWall(chain, pushed, { square: from, wall: direction });
      return;
    }
    chain.links.push({
      playerId: pushed.id,
      from,
      to: null,
      ...(landing === "pit" ? { pit: { ...direction } } : { crowd: { ...direction } }),
    });
    this.applyChain(followUp);
  }

  private leaveThePitch(link: PushLink, player: Player, pushed: { by: string; blocked: boolean }): void {
    if (link.pit) this.dropIntoPit(player, link.from, link.pit);
    else if (link.crowd) this.pushIntoCrowd(player, { exitSquare: link.from, into: link.crowd }, pushed);
  }

  private dropIntoPit(player: Player, from: Square, pit: Square): void {
    const carriedBall = ballAt(this.state, from);
    dropIntoSewerPit(player, { from, pit }, this.eventBus);
    if (carriedBall !== undefined) {
      placeBall(this.state, carriedBall, pit);
      this.queue(new BounceOperation(pit, { ball: carriedBall }), true);
    }
    if (player.teamId === this.state.activeTeamId)
      this.later(() => {
        this.callbacks.onTurnover("Fell into a Sewer Pit");
      });
  }

  private pushIntoWall(
    chain: PushChain,
    pushed: Player,
    at: { square: Square; wall: Square }
  ): void {
    this.chain = null;
    const attacker = this.getPlayerById(chain.attackerId);
    const defender = this.getPlayerById(chain.links[0]?.playerId ?? pushed.id);
    if (!attacker || !defender) return;
    const pow = chain.knockDownDefender ?? isPow(chain.resultType);
    const isDefender = pushed.id === defender.id;
    const fell = this.hitTheWall(pushed, at, pow && isDefender);
    if (fell)
      this.knockDownAgainstWall(chain.attackerId, pushed, pow && isDefender);
    if (pow && isDefender) {
      this.flow()?.add(new FinishBlockOperation(attacker.id));
      return;
    }
    const frenzy = !!chain.frenzy && !(fell && isDefender);
    this.resolveRefusedPush(attacker, defender, pow, frenzy);
  }

  private hitTheWall(
    pushed: Player,
    { square, wall }: { square: Square; wall: Square },
    knockedDown: boolean
  ): boolean {
    const fell =
      knockedDown ||
      this.diceController.rollD6(
        barricadeBetween(square, wall)
          ? "Pushed into the Barricade"
          : "Pushed into the Wall"
      ) >= 4;
    this.eventBus.emit(GameEventNames.PlayerPushedIntoWall, {
      playerId: pushed.id,
      square: { ...square },
      wall: { ...wall },
      fell,
    });
    return fell;
  }

  private flow() {
    return this.callbacks.getFlowManager?.();
  }

  private knockDownAgainstWall(
    attackerId: string,
    player: Player,
    knockedDown: boolean
  ): void {
    this.knockDownTarget(player);
    const modifier = knockedDown ? activeRules().armour.wallPush : 0;
    this.flow()?.add(
      new InOrderOperation([
        new ArmourOperation(
          player.id,
          attackerId,
          undefined,
          "block",
          modifier
        ),
        ...this.dropOn(player.gridPosition),
      ]),
      true
    );
  }

  private carryBall(from: Square, to: Square): boolean {
    const ball = ballAt(this.state, from);
    if (ball === undefined) return false;
    const resting = ballAt(this.state, to);
    if (resting !== undefined) markStray(this.state, resting);
    placeBall(this.state, ball, to);
    this.eventBus.emit(GameEventNames.BallPlaced, { ...to, ...this.awaitingFollowUp() });
    return true;
  }

  private fallThroughTrapdoor(
    player: Player,
    square: Square,
    {
      carriedBall,
      bounceLooseBall,
    }: { carriedBall: boolean; bounceLooseBall: boolean }
  ): boolean {
    if (!trapdoorOpens(this.state, this.diceController, player, square)) {
      return false;
    }
    delete player.gridPosition;
    if (bounceLooseBall) {
      this.callbacks.getFlowManager?.()?.add(new BounceOperation(square), true);
    }
    this.queueCrowdInjury(player, square, { trapdoor: { carriedBall } });
    return true;
  }

  private queueCrowdInjury(
    player: Player,
    square: Square,
    fall: Omit<CrowdFall, "isTurnover">
  ): void {
    const flowManager = this.callbacks.getFlowManager?.();
    if (!flowManager) return;
    const isTurnover =
      player.teamId === flowManager.context.gameService.getActiveTeamId();
    this.queue(new CrowdInjuryOperation(player.id, square, { ...fall, isTurnover }), true);
  }

  private settlePushedTarget(
    chain: PushChain,
    { first, to, knockDownDefender, landing }: PushedTarget
  ): void {
    if (landing.fellThrough.has(first.playerId)) return;
    if (!knockDownDefender) {
      if (chain.stripBall && this.ballAt(to)) this.flow()?.add(new BounceOperation(to), true);
      return;
    }
    const defender = this.getPlayerById(first.playerId);
    if (defender) this.landPushedTarget(chain, defender, to, landing);
  }

  private landPushedTarget(
    chain: PushChain,
    defender: Player,
    to: Square,
    landing: ChainLanding
  ): void {
    const onLooseBall = landing.landedOnLooseBall.has(defender.id);
    const underfoot = onLooseBall ? ballAt(this.state, to) : landing.strayBall;
    this.knockDownOnSquare(chain.attackerId, defender, {
      underfoot: underfoot === undefined ? [] : [new BounceOperation(to, { ball: underfoot })],
      after: onLooseBall ? [] : this.dropOn(to),
    });
  }

  private dropOn(square: Square | undefined): GameOperation[] {
    const ball = ballAt(this.state, square);
    return square && ball !== undefined ? [dropFrom(square, ball)] : [];
  }

  private knockDownOnSquare(
    attackerId: string,
    defender: Player,
    { underfoot = [], after }: { underfoot?: GameOperation[]; after: GameOperation[] }
  ): void {
    this.knockDownTarget(defender);
    const attacker = this.getPlayerById(attackerId);
    if (attacker && hasSkill(attacker.skills, SkillType.PILE_DRIVER)) {
      this.pileDriverTargets.set(attackerId, defender.id);
    }
    this.callbacks
      .getFlowManager?.()
      ?.add(
        new InOrderOperation([
          ...underfoot,
          new ArmourOperation(defender.id, attackerId),
          ...after,
        ]),
        true
      );
  }
}
