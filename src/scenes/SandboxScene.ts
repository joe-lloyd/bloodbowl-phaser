import { labSettings } from "../game/presentation/pauseLab";
import { SkillType } from "../types/Skills";
import { kickoffTurnOf } from "../game/kickoff/kickRecord";
import Phaser from "phaser";
import { GameScene } from "./GameScene";
import { dropBallSprites } from "./boardSprites";
import type { GameSceneData } from "./matchStart";
import { GamePhase } from "../types/GameState";
import { arenaTeam } from "./sandboxTeam";

import { ServiceContainer } from "../services/ServiceContainer";
import { GameService } from "../services/GameService";
import { ScenarioLoader } from "../services/ScenarioLoader";
import { type IEventBus } from "../services/EventBus";
import { GameEventNames } from "@/types/events";
import type { Scenario } from "../types/Scenario";
import {
  findSandboxScenario, labScenario, openingTeams, rostersFor,
  scenarioFromUrl, showScenarioInUrl, type ScenarioRequest,
} from "./sandboxScenario";
import {
  ARENA_SCENARIO_ID,
  ARENA_TEAMS,
} from "./sandboxDefaultTeams";
import { type SeatedTeams, seatedTeams } from "../game/seating";
import { setUpSeats } from "../game/setup/deployment";
import {
  activeLayout,
  DEATHBOWL_FORMAT,
} from "../game/variants/activeMatch";

export class SandboxScene extends GameScene {
  private arena: SeatedTeams | null = null;

  protected override readonly artArrival = "wait";

  constructor() {
    super("SandboxScene");
  }

  private initArena(): void {
    const teams = seatedTeams(
      ARENA_TEAMS.map(({ roster, name, colour }) =>
        arenaTeam(roster, name, colour)
      )
    );
    const initialState = {
      ...GameService.createInitialState({
        teams,
        startingPhase: GamePhase.SANDBOX_IDLE,
      }),
      ...DEATHBOWL_FORMAT,
    };
    const { gameService } = ServiceContainer.initialize({
      eventBus: this.getBrowserEventBus(),
      teams,
      initialState,
    });
    setUpSeats(gameService.getSeating(), activeLayout());
    this.arena = teams;
    super.init({ teams });
  }

  private getBrowserEventBus(): IEventBus {
    return (globalThis as unknown as { eventBus: IEventBus }).eventBus;
  }

  override init(data: Partial<GameSceneData> & { labBus?: IEventBus }): void {
    this.arena = null;
    if (scenarioFromUrl()?.scenarioId === ARENA_SCENARIO_ID) {
      this.initArena();
    } else if (data.teams) {
      const initialState = GameService.createInitialState({ teams: data.teams, startingPhase: GamePhase.SANDBOX_IDLE }
      );
      ServiceContainer.initialize({ eventBus: this.getBrowserEventBus(), teams: data.teams, initialState: initialState });
      super.init({ teams: data.teams });
    } else {
      const teams = openingTeams();
      const initialState = GameService.createInitialState({ teams, startingPhase: GamePhase.SANDBOX_IDLE }
      );
      ServiceContainer.initialize({ eventBus: data.labBus ?? this.getBrowserEventBus(), teams, initialState: initialState });

      super.init({ teams });
    }

    if (!labSettings()) this.listenForScenarios();
    this.events.on(Phaser.Scenes.Events.SHUTDOWN, this.cleanupSandbox, this);
    this.events.on(Phaser.Scenes.Events.DESTROY, this.cleanupSandbox, this);
  }

  private listenForScenarios(): void {
    this.boardReady = false;
    this.pendingScenario = null;
    this.loadScenarioHandler = (request: ScenarioRequest) => {
      if (this.boardReady) this.loadRequested(request);
      else this.pendingScenario = request;
    };
    this.eventBus.on(GameEventNames.UI_LoadScenario, this.loadScenarioHandler);
  }

  private loadScenarioHandler: ((request: ScenarioRequest) => void) | null =
    null;
  private boardReady = false;
  private pendingScenario: ScenarioRequest | null = null;
  private refreshBoardHandler: (() => void) | null = null;
  private playerMovedHandler: (() => void) | null = null;

  override create(): void {
    super.create();

    this.refreshBoardHandler = () => {
      this.refreshDugouts();
    };
    this.eventBus.on(GameEventNames.RefreshBoard, this.refreshBoardHandler);

    this.playerMovedHandler = () => {
      const state = this.gameService.getState();
      if (!kickoffTurnOf(state)) state.turn.activatedPlayerIds.clear();
    };
    this.eventBus.on(GameEventNames.PlayerMoved, this.playerMovedHandler);

    this.boardReady = true;
    if (this.arena) this.reconcileBoard();
    const request = this.pendingScenario ?? scenarioFromUrl();
    this.pendingScenario = null;
    if (!request) return;
    if (labSettings()) {
      this.loadRequested(request);
      return;
    }
    this.time.delayedCall(100, () => {
      this.loadRequested(request);
    });
  }

  private loadRequested(request: ScenarioRequest): void {
    const wantsArena = request.scenarioId === ARENA_SCENARIO_ID;
    if (wantsArena !== (this.arena !== null)) {
      location.assign(showScenarioInUrl(request).href);
      return;
    }
    if (wantsArena) return;
    this.loadScenario(request.scenarioId, request.seed, request.outcomeId);
  }

  private loadScenario(
    scenarioId: string,
    seedOverride?: number,
    outcomeId?: string
  ): void {
    const found = findSandboxScenario(scenarioId, outcomeId);
    if (!found) {
      console.warn(`Scenario not found: ${scenarioId}`);
      this.eventBus.emit(
        GameEventNames.UI_Notification,
        `Scenario not found: ${scenarioId}`
      );
      return;
    }
    const { expectedOutcome } = found;

    const promisedSeed = found.scenario.seed;
    const scenario =
      seedOverride === undefined
        ? found.scenario
        : { ...found.scenario, seed: seedOverride };
    const selected = labSettings() ? labScenario(scenario) : scenario;
    this.swapRosters(selected);
    this.afterTeamArt(() => {
      this.showScenario({ scenario: selected, scenarioId, promisedSeed, expectedOutcome, outcomeId });
    });
  }

  private latestScenarioRequest = 0;

  private afterTeamArt(then: () => void): void {
    const request = ++this.latestScenarioRequest;
    const missing = new Set(
      [...this.queueTeamArt()].filter((key) => !this.textures.exists(key))
    );
    if (missing.size === 0) {
      then();
      return;
    }
    const settle = (key: string) => {
      missing.delete(key);
      const superseded = request !== this.latestScenarioRequest;
      if (missing.size > 0 && !superseded) return;
      this.load.off(Phaser.Loader.Events.FILE_COMPLETE, onLoaded);
      this.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, onFailed);
      if (!superseded) then();
    };
    const onLoaded = (key: string) => {
      settle(key);
    };
    const onFailed = (file: Phaser.Loader.File) => {
      settle(file.key);
    };
    this.load.on(Phaser.Loader.Events.FILE_COMPLETE, onLoaded);
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, onFailed);
    this.load.start();
  }

  private preparePauseLab(scenarioId: string): void {
    if (!labSettings()) return;
    if (scenarioId === "block-injury-casualty" || scenarioId === "lab-blitz") {
      this.gameService.getState().competition = true;
      this.team1.advancementMode = "advanced-league";
      const defender = this.gameService.getPlayerAt(10, 7);
      if (defender) defender.skills = defender.skills.filter((skill) => skill.type !== SkillType.FEND);
      const start = scenarioId === "lab-blitz" ? { x: 14, y: 4 } : { x: 12, y: 7 };
      this.cameraController.fitSquares([{ x: 8, y: 7 }, start], 1);
    } else {
      const start = scenarioId === "lab-pass" ? { x: 2, y: 2 } : { x: 4, y: 5 };
      this.cameraController.fitSquares([start, { x: 10, y: 5 }], 1);
    }
  }

  private showScenario({
    scenario,
    scenarioId,
    promisedSeed,
    expectedOutcome,
    outcomeId,
  }: {
    scenario: Scenario;
    scenarioId: string;
    promisedSeed: number | undefined;
    expectedOutcome: Scenario["expectedOutcome"];
    outcomeId: string | undefined;
  }): void {
    dropBallSprites(this);

    new ScenarioLoader(this.eventBus, this.team1, this.team2).load(scenario);

    this.reloadState(false);
    this.preparePauseLab(scenarioId);
    this.placePlayersOnPitch();

    if (scenario.setup.phase === GamePhase.KICKOFF) {
      const team1Kicks = scenario.setup.activeTeam !== "team2";
      this.kickingTeam = team1Kicks ? this.team1 : this.team2;
      this.receivingTeam = team1Kicks ? this.team2 : this.team1;
    }

    this.eventBus.emit(
      GameEventNames.UI_Notification,
      `Loaded Scenario: ${scenario.name}`
    );

    const effectiveSeed =
      ServiceContainer.getInstance().rngService.getInitialSeed();
    const shownOutcome =
      promisedSeed === undefined || effectiveSeed === promisedSeed
        ? (expectedOutcome ?? scenario.expectedOutcome)
        : undefined;
    this.eventBus.emit(GameEventNames.ScenarioLoaded, {
      name: scenario.name,
      seed: effectiveSeed,
      ...(shownOutcome !== undefined && { expectedOutcome: shownOutcome }),
    });

    const newUrl = new URL(location.href);
    newUrl.searchParams.set("scenario", scenarioId);
    newUrl.searchParams.set("seed", String(effectiveSeed));
    if (outcomeId && expectedOutcome) {
      newUrl.searchParams.set("outcome", outcomeId);
    } else {
      newUrl.searchParams.delete("outcome");
    }
    history.replaceState({ path: newUrl.href }, "", newUrl.href);
  }

  private swapRosters(scenario: Scenario): void {
    this.seat(rostersFor(scenario.setup, [this.team1, this.team2]));
  }

  private cleanupSandbox(): void {
    if (this.loadScenarioHandler) {
      this.eventBus.off(
        GameEventNames.UI_LoadScenario,
        this.loadScenarioHandler
      );
      this.loadScenarioHandler = null;
    }
    this.boardReady = false;
    this.pendingScenario = null;
    if (this.refreshBoardHandler) {
      this.eventBus.off(GameEventNames.RefreshBoard, this.refreshBoardHandler);
      this.refreshBoardHandler = null;
    }
    if (!this.playerMovedHandler) {
      return;
    }

    this.eventBus.off(GameEventNames.PlayerMoved, this.playerMovedHandler);
    this.playerMovedHandler = null;
  }

  public override startSetupPhase(): void {
    this.isSetupActive = false;
    this.eventBus.emit(
      GameEventNames.UI_Notification,
      "Sandbox Mode - Load a scenario to begin"
    );
  }
}
