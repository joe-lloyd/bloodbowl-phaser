import type { ActionMenu, MenuRequest } from "./actionMenu";
import type { IGameService } from "./interfaces/IGameService";
import type { IEventBus } from "./EventBus";
import type { IRNGService } from "./rng/RNGService";
import type { MatchStats } from "../game/progression/MatchStats";
import { uninstallBrowserTestBridge } from "../testing/browserBridge";

export interface MatchView extends Pick<IGameService,
  | "confirmInducements" | "selectInducement" | "removeInducement" | "endTurn"
  | "previewBlock" | "readyForWeather" | "answerInducementChoice" | "rollBlockDice"
  | "tossCoin" | "answerBiteTarget" | "answerCrossAssists" | "answerFoulAssists"
  | "skipKickoffEventStep" | "confirmKickoffEventStep" | "reselectKickoffEventPlayers" | "answerReserveMove"
  | "declareAction" | "movePlayer" | "finishActivation" | "throwBall"
  | "runsCommandsLater"
> {
  getState: IGameService["getState"];
  getPhase: IGameService["getPhase"];
  getSubPhase: IGameService["getSubPhase"];
  getActiveTeamId: IGameService["getActiveTeamId"];
  getTurnNumber: IGameService["getTurnNumber"];
  getSeating: IGameService["getSeating"];
  getTeam: IGameService["getTeam"];
  getTeams: IGameService["getTeams"];
  getPlayerById: IGameService["getPlayerById"];
  getPlayerAt: IGameService["getPlayerAt"];
  getOpponents: IGameService["getOpponents"];
  getTeammates: IGameService["getTeammates"];
  getSetupStatus: IGameService["getSetupStatus"];
  isSetupEligible: IGameService["isSetupEligible"];
  getAvailableMovements: IGameService["getAvailableMovements"];
  getMovementUsed: IGameService["getMovementUsed"];
  canActivate: IGameService["canActivate"];
  canCoinFlip: IGameService["canCoinFlip"];
  hasPlayerActed: IGameService["hasPlayerActed"];
  hasUsedBlitzBlock: IGameService["hasUsedBlitzBlock"];
  isTurnoverInProgress: IGameService["isTurnoverInProgress"];
  getKickoffEventStep: IGameService["getKickoffEventStep"];
  isKickoffTableResolving: IGameService["isKickoffTableResolving"];
  isBlockAwaitingChoice: IGameService["isBlockAwaitingChoice"];
  getInducementOffer: IGameService["getInducementOffer"];
  getDecisionService(): Pick<ReturnType<IGameService["getDecisionService"]>, "pending">;
}

export interface MatchServices {
  readonly eventBus: IEventBus;
  readonly gameService: MatchView;
  readonly rngService: Pick<IRNGService, "rollDie" | "getInitialSeed">;
  readonly matchStats: MatchStats;
  readonly rerolls: Pick<ReturnType<IGameService["getRerollArbiter"]>, "nextTeamReroll" | "teamRerollsLeftFor">;
  actionMenu(request: MenuRequest): ActionMenu;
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
