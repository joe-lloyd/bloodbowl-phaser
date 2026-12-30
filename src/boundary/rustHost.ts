import { z } from "zod";
import type { GameEventMap } from "../services/EventBus";
import type { GameSnapshot, MatchSave } from "../headless/serialization";
import type { LegalActions, PendingDecision } from "../headless/protocol";
import type { MatchStatsSnapshot } from "../game/progression/MatchStats";
import type { TurnManagerState } from "../game/managers/TurnManager";
import type { Player } from "../types/Player";
import type { Team } from "../types/Team";
import { parseJson } from "./json";
import { parseMatchSave } from "./matchSave";

export interface RustHost {
  attach(canvas: HTMLCanvasElement): void;
  onEvent(call: (name: string, data: string | undefined) => void): void;
  onRest(call: () => void): void;
  onCommand(call: (command: string) => void): void;
  execute(command: string): string;
  beginMatch(): string;
  tossCoin(): string | undefined;
  send(name: string, data?: string): boolean;
  pressKey(key: string): void;
  setViewer(company: "local" | "computer" | "online", teamId?: string): void;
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
  isAtRest(): boolean;
  isCaughtUp(): boolean;
  caughtUp(): Promise<void>;
  settled(spritesHeld: boolean): Promise<void>;
  squareToCanvas(x: number, y: number): Float64Array;
  resync(state: string): void;
  destroy(): void;
  free(): void;
}

export interface RustHosts {
  fresh(options: string, seed: number): RustHost;
  resume(save: string, seed: number): RustHost;
  eventNames(): string[];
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
});
const changesSchema = z.custom<HostChanges>(isRecord);
const firstSchema = z.custom<FirstChanges>(isRecord);
const legalSchema = z.custom<LegalActions>(isRecord);
const replySchema = z.object({ ok: z.boolean(), reason: z.string().optional() });

const RUST_MODULE = "/rust/web.js";

const loading: { hosts: Promise<RustHosts> | null } = { hosts: null };

async function load(): Promise<RustHosts> {
  const loaded: unknown = await import(new URL(RUST_MODULE, location.href).href);
  const module = moduleSchema.parse(loaded);
  await module.default();
  return module.Host;
}

export function loadRustHosts(): Promise<RustHosts> {
  loading.hosts ??= load();
  return loading.hosts;
}

export const readChanges = (text: string): HostChanges => parseJson(text, changesSchema);
export const readFirstChanges = (text: string): FirstChanges => parseJson(text, firstSchema);
export const readReply = (text: string) => parseJson(text, replySchema);
export const readLegalActions = (text: string): LegalActions => parseJson(text, legalSchema);
export const readRustSave = (text: string): MatchSave => parseMatchSave(text);

export function readEventData(text: string | undefined): unknown {
  return text === undefined ? undefined : parseJson(text, z.unknown());
}

export function asEventData<Event extends keyof GameEventMap>(
  _event: Event,
  data: unknown
): GameEventMap[Event] {
  return z.custom<GameEventMap[Event]>(() => true).parse(data);
}
