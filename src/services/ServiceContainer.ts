import { referenceActionMenu, type MenuRequest } from "./actionMenu";
import { type IEventBus } from "./EventBus.js";
import { GameService } from "./GameService.js";
import { type IGameService } from "./interfaces/IGameService.js";
import { type SeatedTeams } from "@/game/seating";
import { type GameState } from "@/types/GameState";

import {
  RNGService,
  type IRNGService,
  type RNGState,
} from "./rng/RNGService.js";
import { BlockResolutionService } from "./BlockResolutionService.js";
import {
  MatchStats,
  type MatchStatsSnapshot,
} from "../game/progression/MatchStats.js";
import { type TurnManagerState } from "../game/managers/TurnManager.js";
import { type DelayProvider } from "../game/core/GameFlowManager.js";
import { MatchRegistry, type MatchServices } from "./MatchServices";

interface ServiceContainerOptions {
  eventBus: IEventBus;
  teams: SeatedTeams;
  initialState?: GameState;
  seed?: number;
  existingGame?: GameService;
  browserBus?: IEventBus;
  gameServiceFactory?: (inner: GameService) => IGameService;
  progressionEnabled?: boolean;
  rngState?: RNGState;
  matchStatsState?: MatchStatsSnapshot;
  turnManagerState?: TurnManagerState;
  delay?: DelayProvider;
}

function createRng(options: ServiceContainerOptions): IRNGService {
  const rngSeed = options.rngState?.initialSeed ?? options.seed ?? Date.now();
  console.log(`[ServiceContainer] Initializing RNG with seed: ${String(rngSeed)}`);
  const rng = new RNGService(rngSeed);
  if (options.rngState) rng.restoreState(options.rngState);
  return rng;
}

export class ServiceContainer implements MatchServices {
  static getInstance(): ServiceContainer {
    const current = MatchRegistry.getInstance();
    if (!(current instanceof this)) throw new TypeError("No headless match is open.");
    return current;
  }
  static reset = () => { MatchRegistry.reset(); };

  public readonly eventBus: IEventBus;
  public readonly gameService: IGameService;
  public readonly engineGameService: GameService;
  public readonly rngService: IRNGService;
  public readonly blockResolutionService: BlockResolutionService;
  public readonly matchStats: MatchStats;

  private constructor(options: ServiceContainerOptions) {
    const { eventBus, teams, initialState, gameServiceFactory,
      progressionEnabled = false, matchStatsState, turnManagerState } = options;
    this.eventBus = eventBus;

    this.rngService = createRng(options);
    this.blockResolutionService = new BlockResolutionService(this.rngService);
    this.matchStats = new MatchStats(
      this.eventBus,
      teams,
      matchStatsState?.progressionEnabled ?? progressionEnabled
    );
    if (matchStatsState) this.matchStats.restoreState(matchStatsState);

    const gameService = options.existingGame ?? new GameService({
      eventBus: this.eventBus, teams, rngService: this.rngService,
      blockResolutionService: this.blockResolutionService,
      ...(initialState !== undefined && { initialState }),
      ...(options.delay && { delay: options.delay }),
    });
    this.engineGameService = gameService;
    if (turnManagerState) {
      gameService.restoreTurnManagerState(turnManagerState);
    }

    this.gameService = gameServiceFactory
      ? gameServiceFactory(gameService)
      : gameService;
  }

  static initialize(options: ServiceContainerOptions): ServiceContainer {
    return MatchRegistry.bind(new ServiceContainer(options));
  }

  actionMenu(request: MenuRequest) {
    return referenceActionMenu(this.gameService, request);
  }

  get rerolls() {
    return this.gameService.getRerollArbiter();
  }

  whenIdle(): Promise<void> {
    return this.gameService.getFlowContext().flowManager.whenIdle();
  }
}
