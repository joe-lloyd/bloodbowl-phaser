import type { DodgeMotion } from "../../presentation/dodgeMotion";
import type { StaggerEnd } from "../../presentation/pushMotion";
import type { JumpStyle } from "../../presentation/jumpMotion";
import type { Frame } from "../../rules/frames";
import type { DeploymentUse } from "../../setup/deployment";
import type { Player } from "../../../types/Player";
import type { FormationPosition, SavedPosition } from "../../../types/SetupTypes";
import type { Team } from "../../../types/Team";
import type { SeatedTeams } from "../../seating";
import type { SubPhase } from "../../../types/GameState";

interface Point {
  x: number;
  y: number;
}

interface PlayerVisual {
  x: number;
  y: number;
  motion: Promise<void>;
  updateStatus(): void;
  animateMovement(path: Point[], dodge?: DodgeMotion): Promise<void>;
  animateKickGesture(dir?: number): void;
  animateThrow(path: Point[]): Promise<void>;
  animateThrowGesture(dir?: number): void;
  playAction(anim: "block" | "pass" | "swing", target?: Point, fallback?: () => void): void;
  animateJump(path: Point[], style: JumpStyle): Promise<void>;
  getPlayer(): Player;
  getHeadOffset(): number;
  queueMove(): () => void;
  barge(target: Point): Promise<void>;
  animateStagger(target: Point, end?: StaggerEnd): Promise<void>;
  canStagger(): boolean;
  awaitShove(): void;
  passRelease(): number | undefined;
  leanToward(target: Point): Promise<void>;
  stepBack(): Promise<void>;
  setAlpha(value: number): unknown;
  setVisible(value: boolean): unknown;
}

interface BallVisual {
  flyTo(target: Point, options: {
    duration: number;
    apex: number;
    endHeight?: number;
    ease?: string;
    release?: number;
    beforeRoll?: boolean;
    onLaunch?: () => void;
  }): Promise<void>;
  bounce(): Promise<void>;
  arrived(): Promise<void>;
}

interface Graphics {
  destroy(): unknown;
  setDepth(depth: number): unknown;
  fillStyle(color: number, alpha?: number): unknown;
  fillPoints(points: Point[], closeShape?: boolean): unknown;
  fillCircle(x: number, y: number, radius: number): unknown;
  setPosition(x: number, y: number): unknown;
  setScale(scale: number): unknown;
  alpha: number;
}

interface CounterTween {
  from: number;
  to: number;
  duration: number;
  ease?: string;
  onUpdate?: (tween: { getValue(): number | null }) => void;
  onComplete?: () => void;
}

interface Tween {
  targets: unknown;
  alpha?: number;
  scale?: number;
  duration: number;
  ease?: string;
  onComplete?: () => void;
}

interface SceneTweens {
  add(options: Tween): unknown;
  addCounter(options: CounterTween): unknown;
}

interface PitchVisual {
  getPixelPosition(x: number, y: number): Point;
  getPointPosition(x: number, y: number): Point;
  markBallLanding(square: Point): void;
  clearBallLanding(landed?: boolean): void;
  setPathBehindPlayers(behind: boolean): void;
  highlightSquare(square: Point, color: number): { destroy(): void };
  clearOtherCoachTarget(): void;
}

export interface KickoffScene {
  teams: SeatedTeams;
  kickingTeam: Team;
  placeBallVisual(x: number, y: number, height?: number): void;
  refreshDugouts(): void;
  ballSprite: BallVisual | null;
  playerSprites: ReadonlyMap<string, PlayerVisual>;
  pitch: Pick<PitchVisual, "getPixelPosition" | "markBallLanding" | "clearBallLanding" | "setPathBehindPlayers" | "highlightSquare">;
  tweens: SceneTweens;
}

export interface PlayScene {
  startPlayPhase(): void;
  refreshDugouts(): void;
  ballLeaving(square: Point, height: number): BallVisual | null;
  squareSettled(square: Point): Promise<unknown>;
  reconcileBallVisual(): void;
  reconcilePlayerLocation(playerId: string, change: { kind: "status"; settled: Promise<void> }): void;
  ballSprite: BallVisual | null;
  playerSprites: ReadonlyMap<string, PlayerVisual>;
  pitch: PitchVisual;
  tweens: SceneTweens;
  add: { graphics(options?: { x?: number; y?: number }): Graphics };
  cameras: { main: { shake(duration: number, intensity: number): unknown } };
  createBombSprite(x: number, y: number): { x: number; y: number; rotation: number; destroy(): void };
}

interface FormationCommands {
  isBuiltIn(name: string): boolean;
  deleteFormation(key: string, name: string): boolean;
  saveFormation(key: string, positions: SavedPosition[], name: string): void;
  loadFormation(key: string, name: string): SavedPosition[] | null;
  getFormation(key: string, name: string, isTeam1: boolean): FormationPosition[] | null;
  listAllFormations(key: string, isTeam1: boolean): {
    name: string;
    builtIn: boolean;
    use: DeploymentUse;
    positions: FormationPosition[];
  }[];
}

export interface SetupScene {
  teams: SeatedTeams;
  kickingTeam: Team;
  receivingTeam: Team;
  celebrateDugout(teamId: string): Promise<void>;
  disableSetupInteraction(): void;
  enablePlacement(team: Team, frame: Frame): void;
  highlightSetupZone(frame: Frame): void;
  refreshDugouts(): void;
  formationManager: FormationCommands;
  placementController: { clearPlacements(): void; syncFromTeam(): void };
}

export interface TouchdownScene {
  refreshDugouts(): void;
  playerSprites: ReadonlyMap<string, Pick<PlayerVisual, "updateStatus">>;
  input: { on(event: "pointerdown", handler: () => void): void; off(event: "pointerdown", handler: () => void): void };
}

export type OrchestratorScene = KickoffScene & PlayScene & SetupScene & TouchdownScene & {
  isSetupActive: boolean;
  startKickoffPhase(subPhase?: SubPhase): void;
  startSetupPhase(): void;
};
