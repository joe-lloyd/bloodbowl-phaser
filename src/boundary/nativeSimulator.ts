import type { Team } from "../types/Team";
import type { DEATHBOWL_FORMAT, MatchFormat } from "../game/variants/activeMatch";
import type { GamePhase } from "../types/GameState";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { readFileSync } from "node:fs";
import { z } from "zod";
import type { InducementInventoryEntry } from "../types/Inducements";
import type { GameEventMap } from "../services/EventBus";
import type { MatchStatsSnapshot } from "../game/progression/MatchStats";
import type { GameSnapshot } from "../headless/serialization";
import type { HeadlessCommand, PendingDecision } from "../headless/protocol";
import type { MatchSave } from "../headless/serialization";
import { cargoEnvironment } from "./cargo";
import { parseJson } from "./json";
import { simulatorProcess } from "./simulatorProcess";

const environment = z.object({
  BB_SIM_ENGINE: z.enum(["rust", "typescript"]).optional(),
  TYPESAFE_API_KEY: z.string().optional(),
  TYPESAFE_MODEL: z.string().optional(),
});

export function simulatorEnvironment() {
  return environment.parse(process.env);
}

export function weightSource(file: string): unknown {
  return parseJson(readFileSync(file, "utf8"), z.record(z.string(), z.unknown()));
}

const index = z.int().nonnegative();
const choice = z.union([z.tuple([index]), z.tuple([index, z.string()])]);
const record = (value: unknown) => typeof value === "object" && value !== null && !Array.isArray(value);
const square = z.object({ x: z.int(), y: z.int() });
const pair = z.tuple([z.int(), z.int()]);
const scene = z.object({
  turnsLeft: z.int(),
  activeSide: z.int(),
  acted: z.int(),
  moveLeft: z.int(),
  lead: pair,
  rerolls: pair,
  ball: square.nullable(),
  toGoal: pair,
  carrier: z.string().nullable(),
  carrierSide: z.int(),
});
const event = z.object({
  positions: z.record(z.string(), square).optional(),
  name: z.custom<keyof GameEventMap>((name) => typeof name === "string"),
  data: z.unknown().optional(),
  active: z.string().optional(),
  held: z.array(z.string()).optional(),
});
const issue = z.object({ rule: z.string(), message: z.string() });
const studiedPlayer = z.tuple([z.string(), z.string(), z.string(), square.nullable(), z.boolean(), z.boolean(), z.boolean()]);
const study = z.object({
  action: z.string(),
  actor: z.string().nullable(),
  phase: z.string(),
  turn: z.int(),
  half: z.int(),
  score: z.record(z.string(), z.int()),
  players: z.array(studiedPlayer),
});
const step = z.object({
  study: study.optional(),
  scene: scene.optional(),
  command: z.custom<HeadlessCommand>(record),
  pending: z.custom<PendingDecision>(record).optional(),
  reason: z.string().optional(),
  phase: z.string(),
  turn: z.string(),
  issues: z.array(issue),
  events: z.array(event),
});
const decision = z.object({
  team: z.union([z.literal(0), z.literal(1)]),
  label: z.string(),
  offered: z.array(z.string()),
  chosen: z.string(),
  steps: z.array(step).min(1),
});
const injuryList = z.array(z.string());
const report = z.object({
  injuries: z.record(z.string(), injuryList).optional(),
  thinkingMs: z.tuple([z.number(), z.number()]),
  final: z.custom<GameSnapshot>(record),
  stats: z.custom<MatchStatsSnapshot>(record),
  decisions: z.array(decision),
  empty: index.optional(),
  stuck: z.string().optional(),
});

const arenaDecision = decision.extend({ team: z.literal([0, 1, 2, 3]) });
const arenaReport = report.extend({
  thinkingMs: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  decisions: z.array(arenaDecision),
});

export type ArenaReport = z.infer<typeof arenaReport>;
export type SimulationReport = z.infer<typeof report>;
export type SimulationEvent = z.infer<typeof event>;
export type SimulationStep = z.infer<typeof step>;

const reply = z.object({
  report: report.optional(),
  choices: z.array(choice),
  checksum: z.string().regex(/^[0-9a-f]{8}$/),
});

export interface SimulationSeat {
  level: "heuristic" | "random" | "planner" | "hard" | "legend";
  weights?: object;
  shape?: { samples: number; options?: number };
}

export interface SimulatorOpening {
  save: MatchSave;
  purchases?: HeadlessCommand[];
}

export interface SimulatorStart {
  start: MatchFormat & { seed: number; teams: [Team, Team]; startingPhase: typeof GamePhase.SETUP };
}

type Request = (SimulatorOpening | SimulatorStart) & {
  report?: "match" | "training" | "study";
  inventory?: InducementInventoryEntry[];
  seed: number;
  kicker?: string;
  limit: number;
  coaches: [SimulationSeat, SimulationSeat];
};

interface ArenaRequest {
  start: typeof DEATHBOWL_FORMAT & {
    seed: number;
    teams: readonly [Team, Team, Team, Team];
    startingPhase: typeof GamePhase.SETUP;
  };
  report: "match";
  seed: number;
  limit: number;
  coaches: [SimulationSeat, SimulationSeat, SimulationSeat, SimulationSeat];
}

const binary: { built?: string; worker?: ReturnType<typeof simulatorProcess> } = {};

export function simulatorWorkerArgs(): string[] {
  return simulatorEnvironment().BB_SIM_ENGINE === "typescript" ? [] : [simulator()];
}

export function adoptParentSimulator(): void {
  const executable = process.argv[2];
  if (executable) binary.built = executable;
}

function simulator(): string {
  if (binary.built) return binary.built;
  const folder = path.resolve("rust");
  const target = path.resolve(folder, "target");
  const build = spawnSync("cargo", ["build", "--locked", "--release", "--target-dir", target, "-p", "sim"], {
    cwd: folder,
    env: cargoEnvironment(),
    encoding: "utf8",
  });
  if (build.error) throw build.error;
  if (build.status !== 0) throw new Error(`Could not build the Rust simulator. ${build.stderr}`);
  binary.built = path.resolve(target, "release", process.platform === "win32" ? "sim.exe" : "sim");
  return binary.built;
}

const errorReply = z.object({ error: z.string() });
const response = z.union([reply, errorReply]);
const arenaResponse = z.union([reply.extend({ report: arenaReport }), errorReply]);

async function send(request: Request | ArenaRequest) {
  const input = JSON.stringify(request);
  if (!binary.worker?.running()) binary.worker = simulatorProcess(simulator());
  return binary.worker.send(input);
}

export async function simulate(request: Request) {
  const result = parseJson(await send(request), response);
  if ("error" in result) throw new Error(`Rust simulation failed. ${result.error}`);
  return result;
}

export async function simulateDeathbowl(request: ArenaRequest) {
  const result = parseJson(await send(request), arenaResponse);
  if ("error" in result) throw new Error(`Rust simulation failed. ${result.error}`);
  return result.report;
}
