import { labTurn } from "../game/presentation/labTurns";
import { labSettings } from "../game/presentation/pauseLab";
import { SkillType } from "../types/Skills";
import { kickoffTurnOf } from "../game/kickoff/kickRecord";
import Phaser from "phaser";
import { GameScene } from "./GameScene";
import { dropBallSprites } from "./boardSprites";
import type { GameSceneData } from "./matchStart";
import { GamePhase } from "../types/GameState";
import { arenaTeam, sandboxTeam } from "./sandboxTeam";
import { RosterName } from "../types/Team";
import { type Team } from "../types/Team";

import { ServiceContainer } from "../services/ServiceContainer";
import { GameService } from "../services/GameService";
import { ScenarioLoader } from "../services/ScenarioLoader";
import { type IEventBus } from "../services/EventBus";
import { SCENARIOS } from "../data/scenarios";
import { findRuleConfig } from "../data/ruleScenarios";
import { findKickoffConfig, KICKOFF_TOPIC } from "../data/kickoffScenarios";
import { SCENARIO_CASES } from "../testing/cases";
import { findScenarioCase } from "../testing/scenarioCase";
import { GameEventNames, type UIEvents } from "@/types/events";
import { type PlayerPlacement, type Scenario } from "../types/Scenario";
import {
  ARENA_SCENARIO_ID,
  ARENA_TEAMS,
  SANDBOX_DEFAULT_TEAM1_ROSTER,
  SANDBOX_DEFAULT_TEAM2_ROSTER,
} from "./sandboxDefaultTeams";
import { type SeatedTeams, seatedTeams } from "../game/seating";
import { setUpSeats } from "../game/setup/deployment";
import {
  activateMatchFormat,
  activeLayout,
  DEATHBOWL_FORMAT,
} from "../game/variants/activeMatch";

interface SandboxScenario {
  scenario: Scenario;
  expectedOutcome?: string | undefined;
}

function findSandboxScenario(
  scenarioId: string,
  outcomeId: string | undefined
): SandboxScenario | undefined {
  const film = (globalThis as any).__film?.scenario;
  if (film && scenarioId === "film") return { scenario: film };
  const lab = labSettings();
  const turn = lab && labTurn(lab.play);
  if (turn?.id === scenarioId) return { scenario: turn };
  const scenario = SCENARIOS.find((s) => s.id === scenarioId);
  if (scenario) return { scenario };
  const scenarioCase = findScenarioCase(SCENARIO_CASES, scenarioId);
  if (scenarioCase) return scenarioFromCase(scenarioCase, outcomeId);
  const found = scenarioFromConfig(scenarioId, outcomeId);
  if (found && lab) found.scenario.name = lab.play.title;
  return found;
}

function scenarioFromCase(
  scenarioCase: NonNullable<ReturnType<typeof findScenarioCase>>,
  outcomeId: string | undefined
): SandboxScenario {
  const variant =
    scenarioCase.variants.find((candidate) => candidate.id === outcomeId) ??
    scenarioCase.variants[0];
  if (!variant) throw new Error(`Scenario ${scenarioCase.id} has no variants`);
  return {
    scenario: {
      id: scenarioCase.id,
      name: `${scenarioCase.capability}: ${scenarioCase.name}`,
      description: scenarioCase.description,
      setup: {
        ...scenarioCase.setup,

        team1Roster: scenarioCase.setup.team1Roster ?? RosterName.HUMAN,
        team2Roster: scenarioCase.setup.team2Roster ?? RosterName.HUMAN,
      },
      seed: variant.seed,
    },
    expectedOutcome: variant.expectedOutcome,
  };
}

function scenarioFromConfig(
  scenarioId: string,
  outcomeId: string | undefined
): SandboxScenario | undefined {
  const ruleConfig = findRuleConfig(scenarioId);
  const config = ruleConfig?.config ?? findKickoffConfig(scenarioId);
  if (!config) return undefined;
  return {
    scenario: {
      id: config.id,
      name: `${ruleConfig?.skill ?? KICKOFF_TOPIC}: ${config.name}`,
      description: config.description,

      setup: {
        ...config.setup,
        team1Roster: config.setup.team1Roster ?? RosterName.HUMAN,
        team2Roster: config.setup.team2Roster ?? RosterName.HUMAN,
      },
    },
    expectedOutcome: config.outcomes.find((o) => o.id === outcomeId)?.name,
  };
}

type ScenarioRequest = UIEvents[typeof GameEventNames.UI_LoadScenario];

function scenarioFromUrl(): ScenarioRequest | null {
  const lab = labSettings();
  if (lab) return lab.play;
  const urlParams = new URLSearchParams(location.search);
  const scenarioId = urlParams.get("scenario");
  if (!scenarioId) return null;
  const seed = Number(urlParams.get("seed") ?? NaN);
  const outcomeId = urlParams.get("outcome");
  return {
    scenarioId,
    ...(Number.isFinite(seed) && { seed }),
    ...(outcomeId !== null && { outcomeId }),
  };
}

function showScenarioInUrl(request: ScenarioRequest): URL {
  const url = new URL(location.href);
  url.searchParams.set("scenario", request.scenarioId);
  for (const [param, value] of [
    ["seed", request.seed],
    ["outcome", request.outcomeId],
  ] as const) {
    if (value === undefined) url.searchParams.delete(param);
    else url.searchParams.set(param, String(value));
  }
  return url;
}

function defaultSandboxTeams(): { team1: Team; team2: Team } {
  const team1 = sandboxTeam(
    SANDBOX_DEFAULT_TEAM1_ROSTER,
    "Test Humans",
    0x4169e1
  );
  const team2 = sandboxTeam(SANDBOX_DEFAULT_TEAM2_ROSTER, "Test Orcs", 0xdc143c);
  team1.coaches = 2;
  team1.cheerleaders = 3;
  team1.apothecary = true;
  team1.dedicatedFans = 2;
  team2.coaches = 1;
  team2.cheerleaders = 2;
  team2.dedicatedFans = 1;
  return { team1, team2 };
}

function swappedTeam(
  roster: RosterName | undefined,
  team: Team,
  seat: 1 | 2
): Team {
  if (!roster || roster === team.rosterName) return team;
  console.log(`[Sandbox] Swapping Team ${String(seat)} to ${roster}`);
  return sandboxTeam(
    roster,
    `Test ${roster} ${String(seat)}`,
    seat === 1 ? 0x4169e1 : 0xdc143c
  );
}

function rostersFor(
  setup: Scenario["setup"] | undefined,
  [team1, team2]: readonly [Team, Team]
): readonly [Team, Team] {
  return [
    swappedTeam(setup?.team1Roster, team1, 1),
    swappedTeam(setup?.team2Roster, team2, 2),
  ];
}

function openingTeams(): readonly [Team, Team] {
  const { team1, team2 } = defaultSandboxTeams();
  const request = scenarioFromUrl();
  const found =
    request && findSandboxScenario(request.scenarioId, request.outcomeId);
  const setup = found?.scenario.setup;
  const teams = rostersFor(setup, [team1, team2]);
  if (setup && labSettings()) {
    keepParticipants(teams[0], setup.team1Placements);
    keepParticipants(teams[1], setup.team2Placements);
  }
  return teams;
}

function keepParticipants(team: Team, placements: PlayerPlacement[]): void {
  team.players = placements.map(({ playerIndex }) => {
    const player = team.players[playerIndex];
    if (!player) throw new Error("Missing pause lab player");
    return player;
  });
  team.coaches = 0;
  team.cheerleaders = 0;
  team.dedicatedFans = 0;
}

function labScenario(scenario: Scenario): Scenario {
  const { setup } = scenario;
  return {
    ...scenario,
    setup: {
      ...setup,
      team1Placements: setup.team1Placements.map((placement, playerIndex) => ({ ...placement, playerIndex })),
      team2Placements: setup.team2Placements.map((placement, playerIndex) => ({ ...placement, playerIndex })),
    },
  };
}

export class SandboxScene extends GameScene {
  private arena: SeatedTeams | null = null;

  protected override readonly artArrival = "wait";

  constructor() {
    super("SandboxScene");
  }

  private initArena(): void {
    const teams = seatedTeams(
      ((globalThis as any).__film?.arena?.teams ?? ARENA_TEAMS).map(({ roster, name, colour }: { roster: RosterName; name: string; colour: number }) =>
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
    const arena = (globalThis as any).__film?.arena;
    if (arena) Object.assign(initialState, { phase: GamePhase.PLAY, subPhase: "TURN_RECEIVING", activeTeamId: teams[0].id, turn: { ...initialState.turn, teamId: teams[0].id, turnNumber: 3 }, balls: arena.balls.map((at: { x: number; y: number }, id: number) => ({ id, at })) });
    const { gameService } = ServiceContainer.initialize({
      eventBus: this.getBrowserEventBus(),
      teams,
      initialState,
    });
    setUpSeats(gameService.getSeating(), activeLayout());
    if (arena) teams.forEach((team, side) => { team.players.forEach((player, i) => { const at = arena.place[side][i]; if (at) { player.gridPosition = { x: at[0], y: at[1] }; } else { delete player.gridPosition; } }); });
    this.arena = teams;
    super.init({ teams });
  }

  private getBrowserEventBus(): IEventBus {
    return (globalThis as unknown as { eventBus: IEventBus }).eventBus;
  }

  override init(data: Partial<GameSceneData> & { labBus?: IEventBus }): void {
    this.arena = null;
    const film = (globalThis as any).__film?.format;
    if (film) activateMatchFormat(film);
    if (scenarioFromUrl()?.scenarioId === ARENA_SCENARIO_ID) {
      this.initArena();
    } else if (data.teams) {
      const initialState = GameService.createInitialState({ teams: data.teams, startingPhase: GamePhase.SANDBOX_IDLE }
      );
      ServiceContainer.initialize({ eventBus: this.getBrowserEventBus(), teams: data.teams, initialState: initialState });
      super.init({ teams: data.teams });
    } else {
      const teams = openingTeams();
      const initialState = { ...GameService.createInitialState({ teams, startingPhase: GamePhase.SANDBOX_IDLE }), ...film };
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

    if (!(globalThis as any).__film) this.eventBus.emit(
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
