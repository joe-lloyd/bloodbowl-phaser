import { readShown, type RustHost } from "../boundary/rustHost";
import type { GameSnapshot } from "../headless/serialization";
import type { EmittedEvent, PendingDecision } from "../headless/protocol";
import { isEventName } from "../services/eventNames";
import type { GameEventMap, IEventBus } from "../services/EventBus";
import type { SeatedTeams } from "../game/seating";
import { GameConfig } from "../config/GameConfig";
import { GameEventNames } from "../types/events";
import type { Team } from "../types/Team";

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

declare global {
  var __bbTestBridge: BrowserTestBridge | undefined;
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

function canvasPoints(values: Float64Array | Int32Array) {
  const result: { x: number; y: number }[] = [];
  for (let i = 0; i < values.length; i += 2) {
    const x = values[i];
    const y = values[i + 1];
    if (x !== undefined && y !== undefined) result.push({ x, y });
  }
  return result;
}

function cameraState(host: RustHost) {
  const [zoom = 1, x = 0, y = 0, pan, scale] = host.cameraState();
  return { zoom, centre: { x, y }, panning: pan === 1, zooming: scale === 1 };
}

let eventLog: EmittedEvent[] = [];
let stopEventRecording: (() => void)[] = [];

function stopRecording(): void {
  for (const stop of stopEventRecording) stop();
  stopEventRecording = [];
}

function recordEvent(
  bus: IEventBus,
  name: keyof GameEventMap
): () => void {
  const listener = (data: GameEventMap[keyof GameEventMap]) => {
    eventLog.push({ name, data });
  };
  bus.on(name, listener);
  return () => { bus.off(name, listener); };
}

function recordEvents(bus: IEventBus): void {
  stopRecording();
  eventLog = [];
  for (const name of Object.values(GameEventNames)) {
    if (isEventName(name)) stopEventRecording.push(recordEvent(bus, name));
  }
}

export function installBrowserTestBridge(ctx: {
  eventBus: IEventBus;
  teams: SeatedTeams;
  host: RustHost;
}): void {
  if (!bridgeAllowed() || typeof window === "undefined") return;

  recordEvents(ctx.eventBus);
  const shown = () => readShown(ctx.host.shown());

  const bridge: BrowserTestBridge = {
    version: TEST_BRIDGE_VERSION,
    snapshot: () => structuredClone(shown().snapshot),
    events: (sinceIndex = 0) => structuredClone(eventLog.slice(sinceIndex)),
    pendingDecision: () => structuredClone(shown().pending ?? null),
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
      if (!match) return [];
      if (match.start.lab?.rehearsal) return ["KickoffPlaygroundScene"];
      return [match.start.lab ? "SandboxScene" : "GameScene"];
    },
    teams: () => [cloneTeam(ctx.teams[0]), cloneTeam(ctx.teams[1])],
    squareToCanvas: (gridX, gridY) =>
      canvasPoints(ctx.host.squareToCanvas(gridX, gridY))[0] ?? null,
    dugoutToCanvas: (teamId) => {
      const seat = ctx.teams.findIndex((team) => team.id === teamId);
      return seat === -1 ? [] : canvasPoints(ctx.host.dugoutToCanvas(seat));
    },
    cameraMoving: () => {
      const current = cameraState(ctx.host);
      return current.panning || current.zooming;
    },
    cameraState: () => cameraState(ctx.host),
    pitchLayers: () => ctx.host.pitchLayers(),
    pitchHighlights: () => canvasPoints(ctx.host.visibleHighlights()),
    canvasSize: () => {
      const canvas = document.querySelector<HTMLCanvasElement>("#game-container canvas");
      return canvas
        ? { width: canvas.width, height: canvas.height }
        : { width: GameConfig.CANVAS_WIDTH, height: GameConfig.CANVAS_HEIGHT };
    },
  };

  globalThis.__bbTestBridge = bridge;
}

export function uninstallBrowserTestBridge(): void {
  stopRecording();
  if (!bridgeAllowed() || typeof window === "undefined") return;
  Reflect.deleteProperty(globalThis, "__bbTestBridge");
}
