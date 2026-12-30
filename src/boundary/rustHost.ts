import { z } from "zod";
import type { GamePosition } from "../network/LockstepSession";
import type { GameEventMap } from "../services/EventBus";
import type { GameSnapshot, MatchSave } from "../headless/serialization";
import type { HeadlessCommand, LegalActions, PendingDecision } from "../headless/protocol";
import type { MatchStatsSnapshot } from "../game/progression/MatchStats";
import type { TurnManagerState } from "../game/managers/TurnManager";
import type { MoveReach } from "../game/validators/jumpReach";
import type { InducementOffer } from "../types/Inducements";
import type { Player } from "../types/Player";
import type { Team } from "../types/Team";
import { parseJson } from "./json";
import { parseMatchSave } from "./matchSave";

export interface RustHost {
  attach(canvas: HTMLCanvasElement): void;
  onEvent(call: (name: string, data: string | undefined, changes: string | undefined) => void): void;
  onRest(call: (changes: string) => void): void;
  onDeed(call: (deed: string) => void): void;
  onCommand(call: (command: string) => void): void;
  execute(command: string): string;
  rehearseKickoff(rehearsal: string): string;
  cameraState(): Float64Array;
  pitchSpeed(): number;
  setStopDuration(ms: number): void;
  framePlay(ends: Int32Array): void;
  previewBlock(attacker: string, defender: string): void;
  nextTeamReroll(team: string): "free" | "leader" | "team" | undefined;
  teamRerollsLeftFor(team: string): number;
  rollAward(sides: number): number;
  onceAvailable(player: string, skill: string): boolean;
  canActivate(player: string): boolean;
  canCoinFlip(): boolean;
  hasPlayerActed(player: string): boolean;
  hasUsedBlitzBlock(player: string): boolean;
  setupEligible(player: string): boolean;
  movementUsed(player: string): number;
  availableMovements(player: string, reach: MoveReach): Int32Array;
  inducementOffer(): string;
  playerPose(id: string): Float64Array;
  ballPose(): Float64Array;
  padSquare(): Int32Array;
  pitchLayers(): string[];
  dugoutToCanvas(seat: number): Float64Array;
  beginMatch(): string;
  tossCoin(): string | undefined;
  send(name: string, data?: string): boolean;
  setViewer(company: "local" | "practice" | "computer" | "online", teamId?: string): void;
  setPaced(paced: boolean): void;
  diceFlight(flying: boolean): Promise<void>;
  changes(): string | undefined;
  state(): string;
  onlineState(): string;
  shown(): string;
  save(savedAt: number): string;
  legalActions(playerId?: string): string;
  checksum(): string;
  pending(): string | undefined;
  isSuspended(): boolean;
  isAtRest(): boolean;
  isCaughtUp(): boolean;
  boardDrawn(): Promise<void>;
  caughtUp(): Promise<void>;
  settled(spritesHeld: boolean): Promise<void>;
  visibleHighlights(): Int32Array;
  squareToCanvas(x: number, y: number): Float64Array;
  resync(state: string): void;
  destroy(): void;
  free(): void;
}

export interface RustHosts {
  worldSquare(x: number, y: number): Float64Array;
  throwTray(sides: Uint8Array, seed: number): Float64Array | undefined;
  fresh(options: string, seed: number): RustHost;
  offscreen(options: string, seed: number): RustHost;
  resume(save: string, seed: number): RustHost;
  eventNames(): string[];
}

export interface RustRival {
  free(): void;
  follow(deed: string): void;
  resync(state: string): void;
  checksum(): string;
  choose(): string | undefined;
  takeAccepted(): void;
}

interface RustRivals {
  playFixture(options: string, seed: number): string;
  fresh(options: string, level: string, seed: number): RustRival;
  resume(save: string, level: string, seed: number): RustRival;
}

export type TeamChange = Omit<Team, "players"> & { playerIds: string[] };

export interface HostChanges {
  state?: Partial<GameSnapshot>;
  gone?: string[];
  players?: Player[];
  teams?: TeamChange[];
  matchStats?: MatchStatsSnapshot;
  turnManager?: TurnManagerState;
  pending?: PendingDecision | null;
}

export type FirstChanges = Required<Omit<HostChanges, "state" | "gone">> & {
  state: GameSnapshot;
};

const isRecord = (value: unknown): boolean =>
  typeof value === "object" && value !== null;
const isFunction = (value: unknown): boolean => typeof value === "function";

const moduleSchema = z.object({
  default: z.custom<() => Promise<unknown>>(isFunction),
  Host: z.custom<RustHosts>(isFunction),
  Rival: z.custom<RustRivals>(isFunction),
});
const commandSchema = z.custom<HeadlessCommand>(isRecord);
const choiceSchema = z.object({
  teamId: z.string(),
  commands: z.array(commandSchema),
  label: z.string(),
  note: z.string().nullable(),
});
const positionSchema = z.custom<GamePosition>(isRecord);
const changesSchema = z.custom<HostChanges>(isRecord);
const firstSchema = z.custom<FirstChanges>(isRecord);
const offerSchema = z.custom<InducementOffer>(isRecord);
const legalSchema = z.custom<LegalActions>(isRecord);
const shownSchema = z.object({
  snapshot: z.custom<GameSnapshot>(isRecord),
  pending: z.custom<PendingDecision>(isRecord).nullish(),
});

export const readShown = (text: string) => parseJson(text, shownSchema);

const replySchema = z.object({ ok: z.boolean(), reason: z.string().optional() });

const RUST_MODULE = "/rust/web.js";

export type RivalChoice = z.infer<typeof choiceSchema>;

type RustModule = z.infer<typeof moduleSchema>;

const loading: { module: Promise<RustModule> | null } = { module: null };

async function load(): Promise<RustModule> {
  const loaded: unknown = await import(new URL(RUST_MODULE, location.href).href);
  const module = moduleSchema.parse(loaded);
  await module.default();
  return module;
}

export function loadRustModule(): Promise<RustModule> {
  loading.module ??= load();
  return loading.module;
}

export const readOnlineState = (text: string): GamePosition => parseJson(text, positionSchema);
export const readHostCommand = (text: string): HeadlessCommand => parseJson(text, commandSchema);
export const readChanges = (text: string): HostChanges => parseJson(text, changesSchema);
export const readFirstChanges = (text: string): FirstChanges => parseJson(text, firstSchema);
export const readReply = (text: string) => parseJson(text, replySchema);
export const readRivalChoice = (text: string): RivalChoice => parseJson(text, choiceSchema);
export const readOffer = (text: string): InducementOffer => parseJson(text, offerSchema);
export const readLegalActions = (text: string): LegalActions => parseJson(text, legalSchema);
export const readRustSave = (text: string): MatchSave => parseMatchSave(text);

export function readMoves(values: Int32Array) {
  const moves = [];
  for (let offset = 0; offset < values.length; offset += 3) {
    const x = values[offset];
    const y = values[offset + 1];
    const cost = values[offset + 2];
    if (x === undefined || y === undefined || cost === undefined)
      throw new Error("Missing square or movement cost from the Rust pitch");
    moves.push({ x, y, cost });
  }
  return moves;
}

export function readEventData(text: string | undefined): unknown {
  return text === undefined ? undefined : parseJson(text, z.unknown());
}

export function asEventData<Event extends keyof GameEventMap>(
  _event: Event,
  data: unknown
): GameEventMap[Event] {
  return z.custom<GameEventMap[Event]>(() => true).parse(data);
}
