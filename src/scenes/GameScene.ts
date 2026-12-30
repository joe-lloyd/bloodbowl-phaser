import Phaser from "phaser";
import { drawsFor } from "../game/presentation/screenSettled";
import { Pitch } from "../game/elements/Pitch";
import { PlayerSprite } from "../game/elements/PlayerSprite";
import { BombSprite } from "../game/elements/BombSprite";
import { BallSprite } from "../game/elements/BallSprite";
import { Dugout } from "../game/elements/Dugout";
import { SidelineTerrace } from "../game/elements/SidelineTerrace";
import { preloadSidelineArt } from "../game/elements/SidelineStaffSprite";
import { preloadCrowdGang, subscribeCrowdGang } from "./crowdGang";
import {
  createVenueBackdrop,
  preloadVenue,
  type VenueBackdrop,
} from "../game/elements/venue/backdrop";
import { artPositionOf, modelFor, preloadPlayerArt } from "../game/presentation/playerArt";
import { type Arrival, preloadLooks } from "../game/presentation/layered/lookTextures";
import { stopWarming } from "../boundary/warmFiles";
import { appearanceOf } from "../game/names/playerIdentity";
import { type Team, type TeamColors } from "../types/Team";
import { GameConfig } from "../config/GameConfig";
import { ServiceContainer } from "../services/ServiceContainer";
import { type IGameService } from "../services/interfaces/IGameService";
import { type IEventBus } from "../services/EventBus";
import { SubPhase } from "../types/GameState";
import { GameEventNames } from "../types/events";
import { SetupValidator } from "../game/validators/SetupValidator";
import { FormationManager } from "../game/managers/FormationManager";
import { PlayerPlacementController } from "../game/controllers/interaction/PlayerPlacementController";
import { MovementValidator } from "../game/validators/MovementValidator";
import { GameplayInteractionController } from "../game/controllers/interaction/GameplayInteractionController";
import { SceneOrchestrator } from "../game/controllers/handlers/SceneOrchestrator";
import { CameraController } from "../game/controllers/camera/CameraController";
import { screenCameraScene } from "../game/controllers/camera/screenCamera";
import { TouchController } from "../game/controllers/camera/TouchController";
import { measureHudRects, watchHudPanels } from "../game/presentation/hudRects";
import { type CompetitionContext } from "../competition/types";
import { MatchAutosave } from "../game/persistence/MatchAutosave";
import { kitOf } from "../game/presentation/kits";
import { matchPitch, pitchLighting } from "../game/presentation/matchStyle";
import { activeLayout } from "../game/variants/activeMatch";
import { type SeatedTeams } from "../game/seating";
import type { Frame } from "../game/rules/frames";
import {
  ensureMatchServices,
  type GameSceneData,
  resolveMatchStart,
  startAutosave,
  startDiceLog,
} from "./matchStart";
import { followMatchWithCamera } from "./matchCamera";
import { subscribeWallHits } from "./wallHitEffects";
import { keepScreenAwake, type ScreenWake } from "../boundary/screenWake";
import * as board from "./boardSprites";
import { subscribeBoardEvents, subscribeTurnMarkers } from "./boardEvents";
import { subscribeSkillCallouts } from "./skillCallouts";
import { subscribeBallFlights } from "./ballFlights";
import { subscribeFreezeTime } from "./freezeTime";
import { followPad } from "./padBoard";
import { wirePointerInput, wireTouchInput } from "./boardInput";
import {
  applyPitchRepositioning,
  dragSolidDefencePlayers,
  listenToPlacement,
} from "./setupPlacement";

export class GameScene extends Phaser.Scene {
  public pitch!: Pitch;
  public venue!: VenueBackdrop;
  private stadiumSource!: ReturnType<typeof preloadVenue>;
  private ground: ReturnType<typeof matchPitch> = "fair";

  public getPitch(): Pitch | undefined {
    return this.pitch;
  }

  public team1!: Team;
  public team2!: Team;
  private seatedTeams!: SeatedTeams;

  public get teams(): SeatedTeams {
    return this.seatedTeams;
  }

  protected seat(teams: SeatedTeams): void {
    this.seatedTeams = teams;
    [this.team1, this.team2] = teams;
  }
  public kickingTeam!: Team;
  public receivingTeam!: Team;

  public dugouts = new Map<string, Dugout>();
  public staffTerraces: SidelineTerrace[] = [];

  private validator!: SetupValidator;
  public formationManager!: FormationManager;
  public placementController!: PlayerPlacementController;
  protected orchestrator!: SceneOrchestrator;

  private movementValidator!: MovementValidator;
  public gameplayController!: GameplayInteractionController;
  public cameraController!: CameraController;
  private touchController: TouchController | null = null;

  public gameService!: IGameService;
  public eventBus!: IEventBus;

  public playerSprites = new Map<string, PlayerSprite>();

  private raisedSprite: PlayerSprite | null = null;

  private remoteSelectedPlayerId: string | null = null;
  public isSetupActive = false;
  public ballSprite: BallSprite | null = null;
  public spareBallSprite: BallSprite | null = null;
  public competitionContext: (CompetitionContext) | undefined;
  private autosave: MatchAutosave | null = null;
  private diceLog: { dispose(): void } | null = null;
  private screenWake: ScreenWake | null = null;
  private resumedMatch = false;
  private autosaveEnabled = false;

  private busSubscriptions: (() => void)[] = [];

  public subscribe<
    K extends keyof import("../services/EventBus").GameEventMap,
  >(
    event: K,
    handler: (data: import("../services/EventBus").GameEventMap[K]) => void
  ): void {
    this.eventBus.on(event, handler);
    this.busSubscriptions.push(() => {
      this.eventBus.off(event, handler);
    });
  }

  public isSceneLive(where: string): boolean {
    const shutdown = Phaser.Scenes?.SHUTDOWN ?? 8;
    const status = this.sys?.settings?.status;
    if (status !== undefined && status < shutdown) return true;
    console.warn(
      `[GameScene] ${where} ignored: scene "${this.sys?.settings?.key ?? "GameScene"}" is no longer active`
    );
    return false;
  }

  public reloadState(clearPlayerPositions = true): void {
    const container = ServiceContainer.getInstance();
    this.gameService = container.gameService;
    this.eventBus = container.eventBus;

    this.playerSprites.forEach((s) => {
      s.destroy();
    });
    this.playerSprites.clear();
    this.raisedSprite = null;

    if (clearPlayerPositions) {
      const players = this.teams.flatMap((team) => team.players);
      for (const p of players) delete p.gridPosition;
    }

    if (clearPlayerPositions) board.dropBallSprites(this);

    if (this.gameplayController) this.gameplayController.destroy();
    if (this.orchestrator) this.orchestrator.destroy();

    this.initializeControllers();

    this.gameplayController = new GameplayInteractionController(
      { scene: this,gameService: this.gameService,eventBus: this.eventBus,pitch: this.pitch,movementValidator: this.movementValidator }    );

    this.orchestrator = new SceneOrchestrator(
      { scene: this,gameService: this.gameService,eventBus: this.eventBus }    );
    this.setupSceneSpecificListeners();
    this.orchestrator.initialize();

    this.pitch.clearHighlights();
    this.pitch.clearHover();
    this.pitch.clearPath();

    this.rebuildDugouts();

    this.reconcileBoard();
  }

  createBombSprite(x: number, y: number): BombSprite {
    return new BombSprite(this, x, y);
  }

  constructor(key = "GameScene") {
    super({ key });
  }

  init(data: GameSceneData): void {
    const start = resolveMatchStart(data, this.sys.settings.key);
    this.seat(start.teams);
    this.competitionContext = start.competitionContext;
    this.resumedMatch = start.resumed;
    this.autosaveEnabled = start.autosaveEnabled;
    this.kickingTeam = start.kickingTeam;
    this.receivingTeam = start.receivingTeam;

    ensureMatchServices(start, data.progressionEnabled);
    this.diceLog?.dispose();
    this.diceLog = startDiceLog(start, this.sys.settings.key);

    const container = ServiceContainer.getInstance();
    this.gameService = container.gameService;
    this.eventBus = container.eventBus;
  }

  preload(): void {
    stopWarming();
    const seed = this.sys.settings.key === "GameScene"
      ? ServiceContainer.getInstance().rngService.getInitialSeed()
      : undefined;
    this.stadiumSource = preloadVenue(this, this.teams.map((team) => this.kitOf(team.id).primary), seed);
    this.ground = matchPitch(activeLayout().venue, seed);
    this.queueTeamArt();
    this.load.on(Phaser.Loader.Events.PROGRESS, (progress: number) => {
      this.eventBus?.emit(GameEventNames.UI_LoadProgress, { progress });
    });
  }

  protected readonly artArrival: Arrival = "stream";

  protected queueTeamArt(): ReadonlySet<string> {
    const players = this.teams.flatMap((team) =>
      team.players.map((player) => ({
        rosterName: player.artRoster ?? team.rosterName,
        positionName: artPositionOf(player),
        player,
        colors: this.kitOf(team.id),
      }))
    );
    preloadPlayerArt(this, players);
    if (this.artArrival === "wait") preloadCrowdGang(this);
    const crew = this.artArrival === "wait" ? preloadSidelineArt(this, this.teams) : [];
    const looks = preloadLooks(
      this,
      players.map(({ rosterName, positionName, player, colors }) => ({
        model: modelFor(rosterName, positionName),
        appearance: appearanceOf(player, rosterName),
        colors,
      })),
      this.artArrival
    );
    return new Set([...looks, ...crew]);
  }

  create(): void {
    this.venue = createVenueBackdrop(this, this.stadiumSource);
    this.subscribe(GameEventNames.UI_PitchWeather, ({ shelter }) => {
      this.venue.shelter(shelter);
    });
    wirePointerInput(this);

    const origin = this.venue.origin;
    this.pitch = new Pitch(this, origin.x, origin.y);

    this.createDugouts();
    if (this.artArrival === "stream") {
      preloadSidelineArt(this, this.teams);
      preloadCrowdGang(this);
      this.load.start();
    }

    this.movementValidator = new MovementValidator();

    this.gameplayController = new GameplayInteractionController(
      { scene: this,gameService: this.gameService,eventBus: this.eventBus,pitch: this.pitch,movementValidator: this.movementValidator }    );

    this.initializeControllers();

    const panels = watchHudPanels(() => {
      this.cameraController.refreshFraming();
    });
    this.busSubscriptions.push(() => {
      panels.stop();
    });
    const screen = screenCameraScene(this);
    this.cameraController = new CameraController(
      {
        scene: screen,pitch: this.pitch,world: { width: this.venue.width,height: this.venue.height },dugoutPoints: [
          ...[...this.dugouts.values()].flatMap((d) => d.getBounds()),
          ...this.staffTerraces.flatMap((terrace) => terrace.bounds),
        ],
        worldMidpoint: this.cameras.main.midPoint,
        eventBus: this.eventBus,hudRects: () => {
          panels.watch();
          return measureHudRects(
            this.game.canvas,
            { width: screen.scale.width, height: screen.scale.height },
            this.gameService.getKickoffEventStep() !== null
          );
        }
      }    );

    this.touchController = wireTouchInput(this);

    this.orchestrator = new SceneOrchestrator(
      { scene: this,gameService: this.gameService,eventBus: this.eventBus }    );
    this.setupSceneSpecificListeners();
    this.orchestrator.initialize();

    if (this.resumedMatch) {
      this.reconcileBoard();
      this.eventBus.emit(
        GameEventNames.GameStateRestored,
        this.gameService.getState()
      );
      void this.gameService.resumeKick();
    }

    if (this.autosaveEnabled) this.autosave = startAutosave(this);
    this.screenWake?.dispose();
    this.screenWake = keepScreenAwake();

    subscribeTurnMarkers(this);
    subscribeWallHits(this);
    subscribeCrowdGang(this);
    subscribeSkillCallouts(this);
    subscribeBallFlights(this);
    subscribeFreezeTime(this);
    followMatchWithCamera(this);
    followPad(this);
    this.eventBus.emit(GameEventNames.UI_LoadProgress, { progress: 1 });
    this.eventBus.emit(GameEventNames.UI_PitchReady, {
      pitch: this.ground,
      lighting: pitchLighting(this.stadiumSource.artPath),
    });
    if (!this.resumedMatch) this.cameraController.intro();

    this.busSubscriptions.push(
      drawsFor(this.eventBus, () =>
        Promise.all([
          ...[...this.playerSprites.values()].map((sprite) => sprite.motion),
          this.ballSprite?.arrived(),
          this.spareBallSprite?.arrived(),
        ])
      )
    );

    this.events.on(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    this.events.on(Phaser.Scenes.Events.DESTROY, this.shutdown, this);
  }

  private shutdown(): void {
    this.venue?.destroy();
    this.autosave?.dispose();
    this.autosave = null;
    this.diceLog?.dispose();
    this.diceLog = null;
    this.screenWake?.dispose();
    this.screenWake = null;

    for (const unsubscribe of this.busSubscriptions) {
      unsubscribe();
    }
    this.busSubscriptions = [];

    if (this.gameplayController) {
      this.gameplayController.destroy();
    }

    if (this.orchestrator) {
      this.orchestrator.destroy();
    }

    this.touchController?.destroy();
    this.touchController = null;

    if (this.cameraController) {
      this.cameraController.destroy();
    }

    this.playerSprites.forEach((sprite) => {
      sprite.destroy();
    });
    this.playerSprites.clear();

    board.dropBallSprites(this);

    if (this.dugouts) {
      this.dugouts.forEach((dugout) => {
        if (dugout && typeof dugout.destroy === "function") {
          dugout.destroy();
        }
      });
      this.dugouts.clear();
    }
    for (const terrace of this.staffTerraces) {
      terrace.destroy();
    }
    this.staffTerraces = [];

    this.pitch?.destroy();
  }

  public raisePlayerAt(worldX: number, worldY: number): void {
    const square = this.pitch.worldToGrid(worldX, worldY);
    let hovered: PlayerSprite | null = null;
    for (const sprite of this.playerSprites.values()) {
      const at = sprite.getPlayer().gridPosition;
      if (sprite.visible && at?.x === square.x && at.y === square.y) {
        hovered = sprite;
        break;
      }
    }
    if (hovered === this.raisedSprite) return;
    if (this.raisedSprite?.active) this.raisedSprite.setRaised(false);
    hovered?.setRaised(true);
    this.raisedSprite = hovered;
  }

  private createDugouts(): void {
    if (!this.isSceneLive("createDugouts")) return;
    const toWorld = (gx: number, gy: number) =>
      this.pitch.getPointPosition(gx, gy);
    for (const [index, team] of this.teams.entries()) {
      const bench = this.venue.benches[index];
      if (!bench) continue;
      const { squares, facing, gateX } = bench;
      const dugout = new Dugout({ scene: this, team: team, kit: this.kitOf(team.id), squares: squares, toWorld: toWorld, facing: facing, exit: { rows: GameConfig.PITCH_HEIGHT, terrain: activeLayout(), ...(gateX !== undefined && { gateX }) } }
      );
      dugout.setDragCallbacks(
        (id) => {
          this.onDugoutDragStart(id);
        },
        (id, x, y) => {
          this.onDugoutDragEnd(id, x, y);
        }
      );
      this.dugouts.set(team.id, dugout);
      if (!bench.terrace) continue;
      this.staffTerraces.push(
        new SidelineTerrace({ scene: this, team: team, kit: this.kitOf(team.id), squares: squares, project: toWorld, facing: facing, bus: this.eventBus }
        )
      );
    }
  }

  private rebuildDugouts(): void {
    this.dugouts.forEach((d) => {
      d.destroy();
    });
    this.dugouts.clear();
    for (const terrace of this.staffTerraces) {
      terrace.destroy();
    }
    this.staffTerraces = [];
    this.createDugouts();
  }

  private initializeControllers(): void {
    this.validator = new SetupValidator();
    this.formationManager = new FormationManager();
    this.placementController = new PlayerPlacementController(
      {
        _scene: this,pitch: this.pitch,validator: this.validator,isAvailable: (playerId) => this.gameService.isSetupEligible(playerId),getPlayerLimits: (teamId) => {
          const status=this.gameService.getSetupStatus(teamId);
          return status?.swarming
            ? {
              minimum: status.requiredPlayerCount,
              maximum: status.requiredPlayerCount+
                status.swarming.maximumAdditionalPlayers,
            }
            :undefined;
        }
      }    );

    subscribeBoardEvents(this);
  }

  public startSetupPhase(): void {
    this.isSetupActive = true;
  }

  public celebrateDugout(teamId: string): Promise<void> {
    return this.dugouts.get(teamId)?.animateCelebration() ?? Promise.resolve();
  }

  public startPlacement(subPhase: SubPhase): void {
    this.orchestrator.startPlacement(subPhase);
  }

  public highlightSetupZone(frame: Frame): void {
    this.pitch.highlightSetupZone(frame);
  }

  public enablePlacement(activeTeam: Team, frame: Frame): void {
    this.isSetupActive = true;
    this.letBenchMove(activeTeam.id);

    const dugout = this.dugouts.get(activeTeam.id);
    const sprites = dugout ? dugout.getSprites() : new Map();
    this.placementController.enablePlacement(activeTeam, frame, sprites);

    this.repositionTeam = activeTeam;
    applyPitchRepositioning(this);
  }

  private letBenchMove(teamId: string | null): void {
    for (const [id, dugout] of this.dugouts) dugout.setSettingUp(id === teamId);
  }

  public syncPlayerStatuses(): void {
    this.playerSprites.forEach((sprite) => {
      const player = sprite.getPlayer();
      if (player.gridPosition) {
        sprite.updateStatus();
      } else {
        sprite.setVisible(false);
      }
    });
  }

  public disableSetupInteraction(): void {
    this.isSetupActive = false;
    this.repositionTeam = null;
    this.letBenchMove(null);

    if (this.placementController) this.placementController.disablePlacement();
    applyPitchRepositioning(this);
    if (this.pitch) this.pitch.clearHighlights();
  }

  public repositionTeam: Team | null = null;

  public setKickoffSolidDefenceDragPlayers(playerIds: string[]): void {
    dragSolidDefencePlayers(this, playerIds);
  }

  public awaitsEngine(accepted: boolean): boolean {
    return accepted && this.gameService.runsCommandsLater === true;
  }

  private setupSceneSpecificListeners(): void {
    listenToPlacement(this);
  }

  public refreshDugouts(): void {
    if (!this.isSceneLive("refreshDugouts")) return;
    this.dugouts.forEach((d) => {
      d.refresh();
    });
    if (this.isSetupActive) {
      this.placementController?.syncFromTeam();

      this.placementController?.applySetupHitAreas();
    }
    this.placePlayersOnPitch();
  }

  public startPlayPhase(): void {
    this.isSetupActive = false;
    this.repositionTeam = null;
    this.letBenchMove(null);
    applyPitchRepositioning(this);
    this.placementController?.restoreFigureHitAreas();
    this.pitch.clearHighlights();
    this.eventBus.emit(GameEventNames.UI_HideSetupControls, undefined);

    this.placePlayersOnPitch();
  }

  public startKickoffPhase(subPhase?: SubPhase): void {
    this.startPlayPhase();

    if (subPhase === SubPhase.ROLL_KICKOFF) {
      this.eventBus.emit(
        GameEventNames.UI_Notification,
        "Select Kicker & Target"
      );
    }
  }

  public placePlayersOnPitch(): void {
    board.placePlayersOnPitch(this);
  }

  public checkSetupCompleteness(): void {
    this.orchestrator.checkSetupCompleteness();
  }

  public onBackgroundClick(): void {
    if (this.isSetupActive) {
      this.placementController?.deselectPlayer();
      this.pitch.clearHighlights();
    } else {
      this.gameplayController?.deselectPlayer();
    }
  }

  public clearAllHighlights(): void {
    if (this.gameplayController) {
      this.gameplayController.clearAllInteractionHighlights();
    } else {
      this.pitch.clearHighlights();
      this.pitch.clearPath();
      this.pitch.clearHover();
    }
  }

  private onDugoutDragStart(playerId: string): void {
    if (this.isSetupActive) {
      this.placementController.selectPlayer(playerId);
    }
  }

  private onDugoutDragEnd(playerId: string, x: number, y: number): void {
    if (!this.isSetupActive) {
      return;
    }

    const gridPos = this.pitch.worldToGrid(x, y);
    this.placementController.placePlayer(playerId, gridPos.x, gridPos.y);
  }

  public kitOf(teamId: string): TeamColors {
    return kitOf(this.teams, teamId);
  }

  public playerSettled(playerId: string): Promise<void> {
    return this.playerSprites.get(playerId)?.motion ?? Promise.resolve();
  }

  public ballLeaving(square: { x: number; y: number }, height: number): BallSprite | null {
    return board.ballLeaving(this, square, height);
  }

  public squareSettled(square: { x: number; y: number }): Promise<unknown> {
    return board.settledOn(this, square);
  }

  public placeBallVisual(x: number, y: number, height = 0): void {
    board.placeBallVisual(this, x, y, height);
  }

  public reconcileBallVisual(): void {
    board.reconcileBallVisual(this);
  }

  public reconcilePlayerLocation(playerId: string, change: board.LocationChange): void {
    board.reconcilePlayerLocation(this, playerId, change);
  }

  public reconcileBoard(): void {
    board.reconcileBoard(this);
  }

  public highlightPlayer(playerId: string, color = 0xffff00): void {
    const sprite = this.playerSprites.get(playerId);
    if (sprite) {
      sprite.highlight(color);
    }
  }

  public unhighlightPlayer(playerId: string): void {
    const sprite = this.playerSprites.get(playerId);
    if (sprite) {
      sprite.unhighlight();
    }
  }

  public setRemoteSelection(playerId: string | null): void {
    if (
      this.remoteSelectedPlayerId &&
      this.remoteSelectedPlayerId !== playerId
    ) {
      this.playerSprites
        .get(this.remoteSelectedPlayerId)
        ?.setRemoteSelected(false);
    }
    this.remoteSelectedPlayerId = playerId;
    if (playerId) {
      this.playerSprites.get(playerId)?.setRemoteSelected(true);
    }
  }
}
