import type { IGameService } from "./interfaces/IGameService";
import type { IEventBus } from "./EventBus";
import type { IRNGService } from "./rng/RNGService";
import type { MatchStats } from "../game/progression/MatchStats";
import { uninstallBrowserTestBridge } from "../testing/browserBridge";

export type MatchView = Pick<IGameService,
  | "getState" | "getPhase" | "getSubPhase" | "getActiveTeamId" | "getTurnNumber"
  | "getSeating" | "getTeam" | "getTeams" | "getPlayerById" | "getPlayerAt"
  | "getOpponents" | "getTeammates" | "getSetupStatus" | "isSetupEligible"
  | "getAvailableMovements" | "getMovementUsed" | "canActivate" | "canCoinFlip"
  | "hasPlayerActed" | "hasUsedBlitzBlock" | "isTurnoverInProgress"
  | "getKickoffEventStep" | "isKickoffTableResolving" | "isBlockAwaitingChoice"
  | "getInducementOffer" | "confirmInducements" | "selectInducement" | "removeInducement"
  | "endTurn" | "previewBlock" | "readyForWeather" | "answerInducementChoice"
  | "rollBlockDice" | "tossCoin" | "answerBiteTarget" | "answerCrossAssists" | "answerFoulAssists"
  | "skipKickoffEventStep" | "confirmKickoffEventStep" | "reselectKickoffEventPlayers" | "answerReserveMove"
  | "declareAction" | "movePlayer" | "finishActivation" | "throwBall" | "runsCommandsLater"
> & {
  getDecisionService(): Pick<ReturnType<IGameService["getDecisionService"]>, "pending">;
};

export interface MatchServices {
  readonly eventBus: IEventBus;
  readonly gameService: MatchView;
  readonly rngService: Pick<IRNGService, "rollDie" | "getInitialSeed">;
  readonly matchStats: MatchStats;
  readonly rerolls: Pick<ReturnType<IGameService["getRerollArbiter"]>, "nextTeamReroll" | "teamRerollsLeftFor">;
  whenIdle(): Promise<void>;
}

class Registry {
  private current: MatchServices | null = null;
  bind<T extends MatchServices>(services: T): T {
    this.current = services;
    return services;
  }

  getInstance(): MatchServices {
    if (!this.current) throw new Error("No match is open.");
    return this.current;
  }

  isInitialized(): boolean {
    return this.current !== null;
  }

  reset(): void {
    uninstallBrowserTestBridge();
    this.current = null;
  }
}

export const MatchRegistry = new Registry();
