import type { GameScene } from "./GameScene";
import type { PlayerSprite } from "../game/elements/PlayerSprite";
import type { PadBoardCommand } from "../types/gameEvents/pad";
import { GameEventNames } from "../types/events";
import { getActiveOnlineMatch } from "../network/OnlineMatch";
import { drawPadMarker, type PadMarker } from "./padMarker";
import { PadSpots, type Spot } from "./padSpots";
import type { Point } from "./padStops";

interface Carried {
  readonly playerId: string;
  readonly placed: boolean;
  readonly sprite: PlayerSprite;
  readonly from: Point;
}

type Pointing = Extract<
  PadBoardCommand,
  { kind: "step" | "press" | "player" | "sideline" }
>;

const WHOLE_PITCH_MS = 600;

const mayAct = () => getActiveOnlineMatch()?.mayAct() !== false;

function isMine(teamId: string): boolean {
  const match = getActiveOnlineMatch();
  return !match || match.myTeamId === teamId;
}

class PadBoard {
  private spot: Spot | null = null;
  private lastSquare: Spot | null = null;
  private carried: Carried | null = null;
  private benchedId: string | null = null;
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
    const ready = this.spot && isMine(teamId) ? this.spots.nearestReady(teamId) : null;
    this.putBack();
    if (ready) this.go(ready);
  }

  endSetup(): void {
    this.putBack();
    this.lastSquare = null;
  }

  startSetup(teamId: string): void {
    this.putBack();
    if (this.spot && isMine(teamId)) this.go(this.spots.start());
  }

  followBoard(): void {
    this.letGo();
    const bench = this.benchedId === null ? null : this.spots.benchOf(this.benchedId);
    if (bench) {
      this.benchedId = null;
      this.go(bench);
    } else if (this.spot && this.spots.isGone(this.spot)) this.go(this.spots.start());
  }

  restore(): void {
    this.letGo();
    if (this.spot && this.spot.kind !== "square")
      this.go(this.lastSquare ?? this.spots.start());
  }

  private steer(command: Extract<PadBoardCommand, { kind: "look" | "zoom" }>): void {
    const camera = this.scene.cameraController;
    if (command.kind === "look") camera.panBy(-command.x, -command.y);
    else camera.zoomOn(this.spots.at(this.spot ?? this.spots.start()), command.factor);
  }

  private point(command: Pointing): void {
    const { spot } = this;
    this.benchedId = null;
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
    const carriedId = this.carried?.playerId ?? null;
    if (command.kind === "step") return this.spots.beside(spot, command.heading, carriedId);
    if (command.kind === "player") return this.spots.nextPlayer(spot, command.by);
    return (
      this.spots.nextSideline(spot, carriedId) ?? this.lastSquare ?? this.spots.middle()
    );
  }

  private go(spot: Spot): void {
    this.spot = spot;
    if (spot.kind === "square") this.lastSquare = spot;
    const at = this.spots.at(spot);
    this.marker ??= drawPadMarker(this.scene);
    this.marker.show(at);
    this.drag(at);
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
    if (this.carried) {
      this.drop(spot, this.carried);
      return;
    }
    if (this.scene.isSetupActive) {
      this.pickUp(spot);
      return;
    }
    if (spot.kind !== "square") return;
    const { x: worldX, y: worldY } = this.spots.at(spot);
    this.scene.gameplayController.handlePointerDown({ worldX, worldY }, false);
  }

  private pickUp(spot: Spot): void {
    const sprite = this.spots.spriteOn(spot);
    if (!sprite?.input?.enabled || !sprite.input.draggable || !mayAct()) return;
    this.carried = {
      playerId: sprite.getPlayer().id,
      placed: spot.kind === "square",
      sprite,
      from: { x: sprite.x, y: sprite.y },
    };
    sprite.emit("dragstart", this.scene.input.activePointer);
    this.marker?.setCarrying(true);
  }

  private drag(at: Point): void {
    this.carried?.sprite.emit("drag", this.scene.input.activePointer, at.x, at.y);
  }

  private drop(spot: Spot, { playerId, sprite, from, placed }: Carried): void {
    const at = this.spots.at(spot);
    const stays =
      (at.x === from.x && at.y === from.y) || (spot.kind !== "square" && !placed);
    if (stays) {
      this.putBack();
      return;
    }
    this.drag(at);
    this.letGo();
    this.benchedId = spot.kind === "square" ? null : playerId;
    sprite.emit("dragend", this.scene.input.activePointer);
  }

  private letGo(): void {
    this.carried = null;
    this.marker?.setCarrying(false);
  }

  private putBack(): void {
    if (!this.carried) return;
    const { sprite, from } = this.carried;
    this.letGo();
    sprite.setPosition(from.x, from.y);
    sprite.setRaised(false);
    this.scene.placementController.deselectPlayer();
  }

  private back(): void {
    if (this.carried) {
      this.putBack();
      return;
    }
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
    this.putBack();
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
  scene.subscribe(GameEventNames.SetupConfirmed, () => {
    board.endSetup();
  });
  scene.subscribe(GameEventNames.UI_ShowSetupControls, ({ activeTeam }) => {
    board.startSetup(activeTeam.id);
  });
  scene.subscribe(GameEventNames.UI_SetupComplete, () => {
    board.followBoard();
  });
  scene.subscribe(GameEventNames.GameStateRestored, () => {
    board.restore();
  });
}
