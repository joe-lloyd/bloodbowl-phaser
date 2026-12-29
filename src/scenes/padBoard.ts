import type { GameScene } from "./GameScene";
import type { PadBoardCommand } from "../types/gameEvents/pad";
import { GameEventNames } from "../types/events";
import { getActiveOnlineMatch } from "../network/OnlineMatch";
import { drawPadMarker, type PadMarker } from "./padMarker";
import { PadSpots, type Spot } from "./padSpots";
import type { Point } from "./padStops";

type Pointing = Extract<
  PadBoardCommand,
  { kind: "step" | "press" | "player" | "sideline" }
>;

const WHOLE_PITCH_MS = 600;

const mayAct = () => getActiveOnlineMatch()?.mayAct() !== false;

class PadBoard {
  private spot: Spot | null = null;
  private lastSquare: Spot | null = null;
  private marker: PadMarker | null = null;

  private readonly scene: GameScene;
  private readonly spots: PadSpots;
  constructor(scene: GameScene) {
    this.scene = scene;
    this.spots = new PadSpots(scene);
  }

  handle(command: PadBoardCommand): void {
    switch (command.kind) {
      case "look":
      case "zoom": this.steer(command); return;
      case "sleep": this.sleep(); return;
      case "back": this.back(); return;
      case "whole-pitch": this.toggleWholePitch(); return;
      case "step":
      case "press":
      case "player":
      case "sideline": this.point(command);
    }
  }

  startTurn(teamId: string): void {
    const ready = this.spot && mayAct() ? this.spots.nearestReady(teamId) : null;
    if (ready) this.go(ready);
  }

  startSetup(): void {
    if (this.spot && mayAct()) this.go(this.spots.start());
  }

  followBoard(): void {
    if (this.spot && this.spots.isGone(this.spot)) this.go(this.spots.start());
  }

  restore(): void {
    if (this.spot && this.spot.kind !== "square") this.spot = this.lastSquare;
  }

  private steer(command: Extract<PadBoardCommand, { kind: "look" | "zoom" }>): void {
    const camera = this.scene.cameraController;
    if (command.kind === "look") camera.panBy(-command.x, -command.y);
    else camera.zoomOn(this.spots.at(this.spot ?? this.spots.start()), command.factor);
  }

  private point(command: Pointing): void {
    const { spot } = this;
    if (!spot) {
      this.scene.cameraController.holdClose();
      this.go(this.spots.start());
      return;
    }
    if (command.kind === "press") {
      this.press(spot);
      return;
    }
    const next = this.pointAt(spot, command);
    if (next) this.go(next);
  }

  private pointAt(spot: Spot, command: Exclude<Pointing, { kind: "press" }>): Spot | null {
    if (command.kind === "step") return this.spots.beside(spot, command.heading);
    if (command.kind === "player") return this.spots.nextPlayer(spot, command.by);
    return this.spots.nextSideline(spot) ?? this.lastSquare ?? this.spots.middle();
  }

  private go(spot: Spot): void {
    this.spot = spot;
    if (spot.kind === "square") this.lastSquare = spot;
    const at = this.spots.at(spot);
    this.marker ??= drawPadMarker(this.scene);
    this.marker.show(at);
    this.inspect(spot, at);
    this.scene.cameraController.trackCursor(at);
  }

  private inspect(spot: Spot, at: Point): void {
    const { eventBus, gameplayController, isSetupActive } = this.scene;
    this.scene.raisePlayerAt(at.x, at.y);
    if (spot.kind === "square" && !isSetupActive) {
      gameplayController.handlePointerMove({ worldX: at.x, worldY: at.y }, false);
      return;
    }
    gameplayController.leavePitch();
    if (spot.kind === "crew") {
      eventBus.emit(GameEventNames.UI_ShowInfo, { kind: "sidelineCrew", crew: spot.info() });
      return;
    }
    const player = this.spots.playerOn(spot);
    if (player) eventBus.emit(GameEventNames.UI_ShowPlayerInfo, player);
    else eventBus.emit(GameEventNames.UI_HidePlayerInfo, undefined);
  }

  private press(spot: Spot): void {
    if (this.scene.isSetupActive || spot.kind !== "square") return;
    const { x: worldX, y: worldY } = this.spots.at(spot);
    this.scene.gameplayController.handlePointerDown({ worldX, worldY }, false);
  }

  private back(): void {
    const { eventBus, gameplayController: gameplay, isSetupActive } = this.scene;
    if (isSetupActive) return;
    const planned = gameplay.waypoints.length > 0 || gameplay.finish !== null;
    const undoes = gameplay.currentActionMode !== null && !gameplay.hasMovedInAction;
    if (!planned && !undoes) this.scene.onBackgroundClick();
    else if (planned) eventBus.emit(GameEventNames.UI_ClearMovePlan, undefined);
    else eventBus.emit(GameEventNames.UI_CancelAction, undefined);
  }

  private toggleWholePitch(): void {
    const camera = this.scene.cameraController;
    if (camera.holdsClose()) {
      camera.letGoOfZoom();
      camera.reset(WHOLE_PITCH_MS);
      return;
    }
    camera.holdClose();
    this.go(this.spot ?? this.spots.start());
  }

  private sleep(): void {
    this.scene.cameraController.letGoOfZoom();
    if (!this.spot) return;
    this.spot = null;
    this.marker?.hide();
    this.scene.gameplayController.leavePitch();
    this.scene.eventBus.emit(GameEventNames.UI_HidePlayerInfo, undefined);
  }
}

export function followPad(scene: GameScene): void {
  const board = new PadBoard(scene);
  scene.subscribe(GameEventNames.UI_Pad, (command) => {
    board.handle(command);
  });
  scene.subscribe(GameEventNames.TurnStarted, ({ teamId }) => {
    board.startTurn(teamId);
  });
  scene.subscribe(GameEventNames.UI_ShowSetupControls, () => {
    board.startSetup();
  });
  scene.subscribe(GameEventNames.UI_SetupComplete, () => {
    board.followBoard();
  });
  scene.subscribe(GameEventNames.GameStateRestored, () => {
    board.restore();
  });
}
