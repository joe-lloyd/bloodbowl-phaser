import { readShown } from "../boundary/rustHost";
import { HeadlessGame } from "../headless/HeadlessGame";
import { type HeadlessGameContext } from "../headless/createHeadlessGame";
import { type GameSnapshot } from "../headless/serialization";
import { type EmittedEvent, type PendingDecision } from "../headless/protocol";
import { GameConfig } from "../config/GameConfig";
import { type Team } from "../types/Team";
import { canvasPixelsPerScreenPixel } from "../game/presentation/screenPixels";
import { isDrawn, type SceneState } from "../game/presentation/drawnScenes";

const TEST_BRIDGE_KEY = "__bbTestBridge" as const;
const TEST_BRIDGE_VERSION = 1;

export interface BridgeTeam {
  id: string;
  name: string;
  rosterName: string;
  coachName: string | null;
  players: { id: string; name: string; positionName: string }[];
}

export interface BrowserTestBridge {
  readonly version: number;

  snapshot(): GameSnapshot;

  events(sinceIndex?: number): EmittedEvent[];

  pendingDecision(): PendingDecision | null;

  phase(): {
    phase: string;
    subPhase: string | null;
    activeTeamId: string | null;
  };

  scenes(): string[];

  teams(): [BridgeTeam, BridgeTeam];

  squareToCanvas(gridX: number, gridY: number): { x: number; y: number } | null;

  dugoutToCanvas(teamId: string): { x: number; y: number }[];

  cameraMoving(): boolean;

  cameraState(): {
    zoom: number;
    centre: { x: number; y: number };
    panning: boolean;
    zooming: boolean;
  } | null;

  pitchLayers(): string[];

  pitchHighlights(): { x: number; y: number }[];

  canvasSize(): { width: number; height: number };
}

function bridgeAllowed(): boolean {
  return (
    (import.meta.env?.DEV === true || import.meta.env?.MODE === "e2e") &&
    import.meta.env?.MODE !== "test"
  );
}

function cloneTeam(team: Team): BridgeTeam {
  return {
    id: team.id,
    name: team.name,
    rosterName: team.rosterName,
    coachName: team.coachName ?? null,
    players: team.players.map((player) => ({
      id: player.id,
      name: player.playerName,
      positionName: player.positionName,
    })),
  };
}

interface BridgeCamera {
  zoom: number;
  width: number;
  height: number;
  scrollX: number;
  scrollY: number;
  worldView: { x: number; y: number; width: number; height: number };
  panEffect: { isRunning: boolean };
  zoomEffect: { isRunning: boolean };
}

function ratioOf(scene: BridgeScene | undefined): number {
  return scene?.scale ? canvasPixelsPerScreenPixel(scene.scale) : 1;
}

interface BridgeScene extends SceneState {
  scene: { key: string };
  scale?: { zoom: number };
  cameras?: { main?: BridgeCamera };
  dugouts?: Map<string, { getBounds(): { x: number; y: number }[] }>;
  getPitch?: () =>
    | {
        getPixelPosition(x: number, y: number): { x: number; y: number };
        layerNames(): string[];
        visibleHighlights(): { x: number; y: number }[];
      }
    | undefined;
}

interface BridgePhaserGame {
  scene?: { getScenes?: (active: boolean) => BridgeScene[] };
  scale?: { width: number; height: number };
}

function phaserGame(): BridgePhaserGame | undefined {
  return (globalThis as unknown as { game?: BridgePhaserGame }).game;
}

function drawnScenes(): BridgeScene[] {
  return (phaserGame()?.scene?.getScenes?.(false) ?? []).filter(isDrawn);
}

function canvasPoints(values: Float64Array | Int32Array) {
  const result: { x: number; y: number }[] = [];
  for (let i = 0; i < values.length; i += 2) {
    const x = values[i];
    const y = values[i + 1];
    if (x !== undefined && y !== undefined) result.push({ x, y });
  }
  return result;
}

function rustCamera() {
  const match = globalThis.__rustMatch;
  if (!match) return null;
  const [zoom = 1, x = 0, y = 0, pan, scale] = match.host.cameraState();
  return { zoom, centre: { x, y }, panning: pan === 1, zooming: scale === 1 };
}

function shown() {
  const match = globalThis.__rustMatch;
  return match && readShown(match.host.shown());
}

let observer: HeadlessGame | null = null;

export function installBrowserTestBridge(ctx: HeadlessGameContext): void {
  if (!bridgeAllowed() || typeof window === "undefined") return;

  observer = new HeadlessGame({ ctx, autoStartOnReady: false });
  const game = observer;

  const bridge: BrowserTestBridge = {
    version: TEST_BRIDGE_VERSION,
    snapshot: () => shown()?.snapshot ?? structuredClone(game.snapshot()),
    events: (sinceIndex = 0) =>
      structuredClone(game.events().slice(sinceIndex)),
    pendingDecision: () => globalThis.__rustMatch ? shown()?.pending ?? null : structuredClone(game.pendingDecision()),
    phase: () => {
      const snapshot = bridge.snapshot();
      return {
        phase: snapshot.phase,
        subPhase: snapshot.subPhase,
        activeTeamId: snapshot.activeTeamId,
      };
    },
    scenes: () => {
      const match = globalThis.__rustMatch;
      if (!match) return drawnScenes().map((scene) => scene.scene.key);
      if (match.start.lab?.rehearsal) return ["KickoffPlaygroundScene"];
      return [match.start.lab ? "SandboxScene" : "GameScene"];
    },
    teams: () => [cloneTeam(ctx.teams[0]), cloneTeam(ctx.teams[1])],
    squareToCanvas: (gridX, gridY) => {
      const match = globalThis.__rustMatch;
      if (match) return canvasPoints(match.host.squareToCanvas(gridX, gridY))[0] ?? null;
      for (const scene of drawnScenes()) {
        const pitch = scene.getPitch?.();
        if (!pitch) continue;
        const world = pitch.getPixelPosition(gridX, gridY);
        const cam = scene.cameras?.main;
        if (!cam) return { ...world };
        const view = cam.worldView;
        const zoomX = view.width ? cam.width / view.width : cam.zoom;
        const zoomY = view.height ? cam.height / view.height : cam.zoom;
        return {
          x: ((world.x - view.x) * zoomX) / ratioOf(scene),
          y: ((world.y - view.y) * zoomY) / ratioOf(scene),
        };
      }
      return null;
    },
    dugoutToCanvas: (teamId) => {
      const match = globalThis.__rustMatch;
      if (match) {
        const seat = match.teams.findIndex((team) => team.id === teamId);
        return seat === -1 ? [] : canvasPoints(match.host.dugoutToCanvas(seat));
      }
      const scene = drawnScenes().find((candidate) => candidate.dugouts);
      const cam = scene?.cameras?.main;
      const points = scene?.dugouts?.get(teamId)?.getBounds() ?? [];
      if (!cam) return points;
      return points.map((world) => ({
        x: ((world.x - cam.worldView.x) * cam.zoom) / ratioOf(scene),
        y: ((world.y - cam.worldView.y) * cam.zoom) / ratioOf(scene),
      }));
    },
    cameraMoving: () => {
      const current = rustCamera();
      if (current) return current.panning || current.zooming;
      return drawnScenes().some((scene) => {
        if (scene.sys.isPaused()) return false;
        const cam = scene.cameras?.main;
        return !!cam && (cam.panEffect.isRunning || cam.zoomEffect.isRunning);
      });
    },
    cameraState: () => {
      if (globalThis.__rustMatch) return rustCamera();
      const scene = drawnScenes().find((candidate) => candidate.getPitch?.());
      const cam = scene?.cameras?.main;
      return cam
        ? {
            zoom: cam.zoom / ratioOf(scene),
            centre: {
              x: cam.scrollX + cam.width / 2,
              y: cam.scrollY + cam.height / 2,
            },
            panning: cam.panEffect.isRunning,
            zooming: cam.zoomEffect.isRunning,
          }
        : null;
    },
    pitchLayers: () => globalThis.__rustMatch?.host.pitchLayers() ??
      drawnScenes().flatMap((scene) => scene.getPitch?.()?.layerNames() ?? []),
    pitchHighlights: () => globalThis.__rustMatch
      ? canvasPoints(globalThis.__rustMatch.host.visibleHighlights())
      : drawnScenes().flatMap(
        (scene) => scene.getPitch?.()?.visibleHighlights() ?? []
      ),
    canvasSize: () => {
      if (globalThis.__rustMatch) {
        const canvas = document.querySelector<HTMLCanvasElement>("#game-container canvas");
        if (canvas) return { width: canvas.width, height: canvas.height };
      }
      const scale = phaserGame()?.scale;
      return {
        width: scale?.width ?? GameConfig.CANVAS_WIDTH,
        height: scale?.height ?? GameConfig.CANVAS_HEIGHT,
      };
    },
  };

  (globalThis as unknown as Record<string, unknown>)[TEST_BRIDGE_KEY] = bridge;
}

export function uninstallBrowserTestBridge(): void {
  if (!bridgeAllowed() || typeof window === "undefined") return;
  observer = null;
  delete (globalThis as unknown as Record<string, unknown>)[TEST_BRIDGE_KEY];
}
