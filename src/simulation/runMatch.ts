import {
  DEFAULT_GAME_TYPE,
  type GameType,
  type MatchType,
} from "../game/variants/gameTypes";
import { gameTypeRules } from "../game/variants/gameTypeRules";
import {
  formatOf,
  keepMatchFormat,
  type MatchFormat,
  type ActiveFormat,
} from "../game/variants/activeMatch";
import { HeadlessGame, tick } from "../headless/HeadlessGame";
import { stabilizeIds } from "../headless/createHeadlessGame";
import {
  type CommandResponse,
  type HeadlessCommand,
} from "../headless/protocol";
import { type GameSnapshot } from "../headless/serialization";
import { canonical, fnv1a } from "../headless/checksum";
import { TeamFactory } from "../game/TeamFactory";
import { createLineupTeam } from "./lineups";
import { GamePhase, type GameState, SubPhase } from "../types/GameState";
import { type Team, RosterName } from "../types/Team";
import { type ActionType } from "../types/events";
import {
  type Candidate,
  type DecisionPoint,
  enumerateDecision,
} from "./candidates";
import { type Coach } from "./coach";
import type { SimulationReport, SimulationStep, SimulatorOpening, SimulatorStart } from "../boundary/nativeSimulator";
import { nativeMatch } from "./nativeMatch";
import { createRuleMonitor } from "./invariants";
import { decisionOrderViolations } from "./decisionOrder";
import {
  Inducement,
  type InducementInventoryEntry,
  buildSeventsInducementProfile,
} from "../types/Inducements";
import { startingFreeInducements } from "../game/inducements/catalog";
import { getMatchInducements } from "../game/inducements/matchInducements";
import { rollDesperateMeasures } from "../game/inducements/desperateMeasures";
import { createCoachRng } from "./rng";
import { type TeamTelemetry, nativeTelemetry, watchMatch } from "./telemetry";

const SIM_LINEUP = "sevens-lineup";
const NO_CANDIDATES = "no-candidates";
export type Lineup = "test-team" | typeof SIM_LINEUP;

export const RECORDING_FORMAT = "bb7-sim-recording" as const;

export type FindingKind =
  | "invariant"
  | "engine-error"
  | "rejected-candidate"
  | typeof NO_CANDIDATES
  | "budget-exhausted";

export interface Finding {
  kind: FindingKind;

  key: string;
  message: string;

  step: number;
  phase: string;
  turn: string;
}

export interface RecordedStep {
  command: HeadlessCommand;
  ok: boolean;
  reason?: string;

  team: 0 | 1;
  label: string;
  note?: string;
}

export interface MatchRecording {
  format: typeof RECORDING_FORMAT;
  version: 1;
  seed: number;
  coachSeed: number;
  rosters: [RosterName, RosterName];
  coaches: [string, string];
  rerolls: number;

  lineup?: Lineup;

  inducements?: boolean;

  matchFormat?: MatchFormat;
  steps: RecordedStep[];
  final: { phase: string; score: [number, number]; hash: string };
  findings: Finding[];

  stats?: [TeamPlayStats, TeamPlayStats];

  telemetry?: [TeamTelemetry, TeamTelemetry];
}

export interface TeamPlayStats {
  turns: number;
  turnovers: number;

  dodges: number;
  failedDodges: number;
  rushes: number;
  failedRushes: number;

  casualties: number;
  completions: number;

  blocks: number;

  actions: Partial<Record<ActionType, number>>;
}

function playStats({ tallies, actions }: TeamTelemetry): TeamPlayStats {
  return {
    turns: tallies.turns,
    turnovers: tallies.turnovers,
    dodges: tallies.dodges,
    failedDodges: tallies.failedDodges,
    rushes: tallies.rushes,
    failedRushes: tallies.failedRushes,
    casualties: 0,
    completions: 0,
    blocks: 0,
    actions: { ...actions },
  };
}

export function refusalFinding(
  command: HeadlessCommand,
  refusal: string | undefined,
  label: string
): { kind: FindingKind; key: string; message: string } {
  const reason = refusal ?? "unknown";
  const engineError =
    /TypeError|ReferenceError|RangeError|Cannot read propert|is not a function|is not defined|of undefined|of null/.test(
      reason
    );
  return {
    kind: engineError ? "engine-error" : "rejected-candidate",
    key: `${command.type}:${reason.replaceAll(/[0-9a-z-]+-player-\d+/g, "<player>").slice(0, 80)}`,
    message: `${label} → ${reason}`,
  };
}

function recordedStep(
  command: HeadlessCommand,
  response: Pick<CommandResponse, "ok" | "reason">,
  team: 0 | 1,
  label: string,
  note: string | undefined
): RecordedStep {
  return {
    command,
    ok: response.ok,
    ...(response.reason && { reason: response.reason }),
    team,
    label,
    ...(note && { note }),
  };
}

type PlayerMatchStats = ReturnType<
  HeadlessGame["ctx"]["matchStats"]["captureState"]
>["players"];

function addPlayerStats(
  stats: [TeamPlayStats, TeamPlayStats],
  playerStats: PlayerMatchStats,
  teamIndex: (teamId: string) => 0 | 1
): void {
  for (const player of playerStats) {
    const side = stats[teamIndex(player.teamId)];
    side.casualties += player.casualties;
    side.completions += player.completions;
    side.blocks += player.blocks;
  }
}

export interface MatchSpec {
  seed: number;

  coachSeed?: number;
  rosters: [RosterName, RosterName];
  coaches: [Coach, Coach];

  rerolls?: number;

  maxCommands?: number;

  inducements?: boolean;

  kickingTeamId?: string;

  game?: HeadlessGame;
  opening?: SimulatorOpening;
  onNativeStudy?: (report: SimulationReport) => void;
  onNativeRolls?: (report: SimulationReport) => void;

  gameType?: GameType;
}

const DEFAULT_MAX_COMMANDS = 6000;

export function createSimGame(
  seed: number,
  rosters: [RosterName, RosterName],
  rerolls: number,
  lineup: Lineup = "test-team",
  format: GameType | MatchFormat = DEFAULT_GAME_TYPE
): HeadlessGame {
  return new HeadlessGame({
    seed,
    teams: simulationTeams(rosters, rerolls, lineup),
    startingPhase: GamePhase.SETUP,
    format: typeof format === "string" ? seededFormat(format, seed) : format,
  });
}

function simulationTeams(
  rosters: [RosterName, RosterName],
  rerolls: number,
  lineup: Lineup
): [Team, Team] {
  const build = lineup === SIM_LINEUP ? createLineupTeam : TeamFactory.createTestTeam;
  const team1 = stabilizeIds(build(rosters[0], "Home", 0xcc0000), "team1");
  const team2 = stabilizeIds(build(rosters[1], "Away", 0x0000cc), "team2");
  team1.rerolls = rerolls;
  team2.rerolls = rerolls;
  return [team1, team2];
}

export function seededFormat(gameType: GameType, seed: number): MatchFormat {
  const { venues } = gameTypeRules(gameType);
  return {
    gameType,
    venue: venues[Math.abs(seed) % venues.length] ?? venues[0],
  };
}

const SIM_INDUCEMENTS: Record<
  MatchType,
  readonly (readonly [Inducement, number])[]
> = {
  sevens: [
    [Inducement.PRAYERS_TO_NUFFLE, 2],
    [Inducement.DESPERATE_MEASURES, 5],
  ],
  "street-bowl": [
    [Inducement.MAGIC_POTION, 2],
    [Inducement.HALFLING_MASTER_CHEF, 1],
  ],
  "beach-bowl": [
    [Inducement.SOUVENIR, 3],
    [Inducement.BLITZERS_BEST_KEGS, 1],
    [Inducement.HALFLING_MASTER_CHEF, 1],
  ],
  "gutter-bowl": [
    [Inducement.LESSER_MAGIC_POTION, 2],
    [Inducement.SUPERIOR_MAGIC_POTION, 1],
    [Inducement.SAWBONES, 1],
    [Inducement.SNACK_STAND, 1],
    [Inducement.NOVICE_WIZARD, 1],
  ],
  deathbowl: [],
};

function simGameType(game: HeadlessGame): MatchType {
  return game.ctx.gameService.getState().gameType ?? DEFAULT_GAME_TYPE;
}

export async function prepareSimInducements(
  game: HeadlessGame,
  sold: boolean
): Promise<void> {
  const inventory = openingInventory(game, sold);
  if (inventory) await commitSimInducements(game, inventory);
}

function openingInventory(game: HeadlessGame, sold: boolean): InducementInventoryEntry[] | undefined {
  if (game.ctx.gameService.getState().inducements) return undefined;
  if (sold) return simInventory(game);
  return startingFreeInducements(simGameType(game)).length > 0 ? [] : undefined;
}

export function holdSimDesperateMeasures(game: HeadlessGame): void {
  const count =
    SIM_INDUCEMENTS[simGameType(game)].find(
      ([inducement]) => inducement === Inducement.DESPERATE_MEASURES
    )?.[1] ?? 0;
  if (count === 0) return;
  const { gameService } = game.ctx;
  const { measures } = getMatchInducements(gameService.getState());
  for (const team of game.ctx.teams)
    measures[team.id] = rollDesperateMeasures(
      gameService.getDiceController(),
      team.id,
      count
    ).map((measure) => ({ measure, used: false }));
}

export async function grantSimInducements(game: HeadlessGame): Promise<void> {
  await commitSimInducements(game, simInventory(game));
}

function simInventory(game: HeadlessGame): InducementInventoryEntry[] {
  return inventoryFor(game.ctx.teams, simGameType(game));
}

function inventoryFor(teams: readonly Team[], gameType: MatchType): InducementInventoryEntry[] {
  return teams.map((team) => team.id).flatMap((ownerTeamId) =>
      SIM_INDUCEMENTS[gameType].map(([inducement, quantity]) => ({
        inducement,
        ownerTeamId,
        quantity,
        remainingUses: quantity,
        price: 0,
        provenance: "free" as const,
        duration: "match" as const,
      }))
    );
}

async function commitSimInducements(
  game: HeadlessGame,
  inventory: InducementInventoryEntry[]
): Promise<void> {
  game.ctx.gameService.commitInducements(
    buildSeventsInducementProfile({ advancedLeague: false }),
    {},
    inventory
  );
  for (let i = 0; i < 20; i++) await tick();
}

export function finding(
  kind: FindingKind,
  key: string,
  message: string,
  step: number,
  snapshot: GameSnapshot
): Finding {
  return {
    kind,
    key: `${kind}:${key}`,
    message,
    step,
    phase: `${snapshot.phase}${snapshot.subPhase ? "/" + snapshot.subPhase : ""}`,
    turn: `${snapshot.turn.isHalf2 ? "H2" : "H1"} T${String(snapshot.turn.turnNumber)} ${snapshot.activeTeamId ?? "-"}`,
  };
}

function uncreditedTouchdowns(
  final: GameSnapshot,
  playerStats: PlayerMatchStats
): string[] {
  const out: string[] = [];
  for (const team of final.teams) {
    const credited = playerStats
      .filter((p) => p.teamId === team.id)
      .reduce((sum, p) => sum + p.touchdowns, 0);
    if (credited !== (final.score[team.id] ?? 0)) {
      out.push(
        `${team.name} scored ${String(final.score[team.id] ?? 0)} but match stats credit ${String(credited)} touchdowns`
      );
    }
  }
  return out;
}

function kickerAtSetup(
  state: GameState,
  kickingTeamId: string | null
): string | null {
  return state.subPhase === SubPhase.SETUP_KICKING
    ? state.activeTeamId
    : kickingTeamId;
}

function kickerAfter(
  command: HeadlessCommand,
  teamId: string,
  kickingTeamId: string | null
): string | null {
  return command.type === "kick-ball" ? teamId : kickingTeamId;
}

function forcedKickoff(
  point: DecisionPoint,
  kickingTeamId: string | undefined
): Candidate | null {
  const flipsCoin = point.candidates.some((c) =>
    c.commands.some((command) => command.type === "coin-flip")
  );
  if (!kickingTeamId || !flipsCoin) return null;
  return {
    kind: "setup",
    commands: [{ type: "start-setup", kickingTeamId }],
    label: "Start with the chosen kicker",
  };
}

function withoutRefused(
  candidates: Candidate[],
  refused: ReadonlySet<string>
): Candidate[] {
  if (refused.size === 0) return candidates;
  return candidates.filter((c) => !refused.has(JSON.stringify(c.commands)));
}

function ranOutOfBudget(final: GameSnapshot, findings: Finding[]): boolean {
  return (
    final.phase !== GamePhase.GAME_OVER &&
    findings.every((f) => f.kind !== NO_CANDIDATES)
  );
}

function matchSettings(spec: MatchSpec) {
  return {
    rerolls: spec.rerolls ?? 3,
    coachSeed: spec.coachSeed ?? spec.seed,
    maxCommands: spec.maxCommands ?? DEFAULT_MAX_COMMANDS,
    inducements: spec.inducements ?? true,
  };
}

interface Played {
  final: GameSnapshot;
  steps: RecordedStep[];
  findings: Finding[];
  playerStats: PlayerMatchStats;
  sides: [TeamTelemetry, TeamTelemetry];
}

function nativeFindings(step: SimulationStep, recorded: RecordedStep, index: number): Finding[] {
  const { phase, turn, command, reason, pending } = step;
  const at = { step: index, phase, turn };
  if (!recorded.ok) {
    const { kind, key, message } = refusalFinding(command, reason, recorded.label);
    return [{ ...at, kind, key: `${kind}:${key}`, message }];
  }
  const issues = [...step.issues, ...decisionOrderViolations(command, pending ?? null, step)];
  return issues.map(({ rule, message }) => ({
    ...at,
    kind: "invariant",
    key: `invariant:${rule}`,
    message,
  }));
}

function nativePlayed(
  teams: readonly Team[],
  report: SimulationReport,
  choices: [number, string?][]
): Played {
  const steps: RecordedStep[] = [];
  const findings: Finding[] = [];
  for (const [index, decision] of report.decisions.entries()) {
    const note = choices[index]?.[1];
    for (const step of decision.steps) {
      const { command, reason } = step;
      const response = reason === undefined ? { ok: true } : { ok: false, reason };
      const recorded = recordedStep(command, response, decision.team, decision.label, note);
      steps.push(recorded);
      findings.push(...nativeFindings(step, recorded, steps.length - 1));
    }
  }
  const { final, empty, stuck } = report;
  if (empty !== undefined) {
    const message = `nothing legal to do (${String(empty)} offered, all refused)`;
    findings.push(finding(NO_CANDIDATES, stuck ?? final.phase, message, steps.length - 1, final));
  }
  return { final, steps, findings, playerStats: report.stats.players, sides: nativeTelemetry(teams, report) };
}

function nativeOpening(spec: MatchSpec) {
  const { rerolls, inducements } = matchSettings(spec);
  if (spec.game) {
    const { game } = spec;
    return {
      format: formatOf(game.ctx.gameService.getState()),
      teams: game.ctx.teams,
      opening: spec.opening ?? { save: game.matchSave() },
      inventory: openingInventory(game, inducements),
    };
  }
  const format = seededFormat(spec.gameType ?? DEFAULT_GAME_TYPE, spec.seed);
  const teams = simulationTeams(spec.rosters, rerolls, SIM_LINEUP);
  const opening: SimulatorStart = {
    start: { ...format, teams, seed: spec.seed, startingPhase: GamePhase.SETUP },
  };
  const free = startingFreeInducements(format.gameType).length > 0 ? [] : undefined;
  const inventory = inducements ? inventoryFor(teams, format.gameType) : free;
  return { teams, opening: spec.opening ?? opening, format, inventory };
}

export async function runMatch(spec: MatchSpec): Promise<MatchRecording> {
  const { rerolls, coachSeed, maxCommands, inducements } = matchSettings(spec);
  const run = nativeMatch(spec);
  if (run) {
    const start = nativeOpening(spec);
    const played = await run(start.opening, { coachSeed, maxCommands, inventory: start.inventory });
    return complete(spec, start.format, nativePlayed(start.teams, played.report, played.choices));
  }
  const game = spec.game ?? createSimGame(spec.seed, spec.rosters, rerolls, SIM_LINEUP, spec.gameType);
  const format = formatOf(game.ctx.gameService.getState());
  const inventory = openingInventory(game, inducements);
  if (inventory) await commitSimInducements(game, inventory);
  const rng = createCoachRng(coachSeed);
  const steps: RecordedStep[] = [];
  const findings: Finding[] = [];
  let kickingTeamId: string | null = null;

  const monitor = createRuleMonitor();
  const telemetry = watchMatch(game);
  let refused = new Set<string>();
  let latest: GameSnapshot | null = null;

  const teamIndex = (teamId: string): 0 | 1 =>
    teamId === game.ctx.teams[0].id ? 0 : 1;
  const report = (
    kind: FindingKind,
    key: string,
    message: string,
    snapshot: GameSnapshot
  ) => {
    findings.push(finding(kind, key, message, steps.length - 1, snapshot));
  };

  while (steps.length < maxCommands) {
    keepMatchFormat(format);
    const state = game.ctx.gameService.getState();
    if (state.phase === GamePhase.GAME_OVER) break;
    kickingTeamId = kickerAtSetup(state, kickingTeamId);
    let taken: GameSnapshot | null = null;
    const snapshot = () => (taken ??= game.snapshot());

    const point = await enumerateDecision(game, kickingTeamId);
    const forced = forcedKickoff(point, spec.kickingTeamId);
    const candidates = forced
      ? [forced]
      : withoutRefused(point.candidates, refused);
    if (candidates.length === 0) {
      report(
        NO_CANDIDATES,
        point.pending?.type ?? state.phase,
        `nothing legal to do (${String(point.candidates.length)} offered, all refused)`,
        snapshot()
      );
      break;
    }

    const team = teamIndex(point.teamId);
    const narrowed = { ...point, candidates };
    const choice = forced
      ? { index: 0 }
      : await spec.coaches[team].choose({
          game,
          get snapshot() {
            return snapshot();
          },
          point: narrowed,
          rng,
        });
    const candidate = candidates[choice.index] ?? candidates[0];
    if (!candidate) break;
    telemetry.decided(narrowed, candidate);

    for (const command of candidate.commands) {
      const before = latest ?? game.snapshot();
      const pendingBefore = game.pendingDecision();
      keepMatchFormat(format);
      const response = await game.execute(command);
      keepMatchFormat(format);
      latest = response.snapshot;
      steps.push(
        recordedStep(command, response, team, candidate.label, choice.note)
      );
      if (!response.ok) {
        const { kind, key, message } = refusalFinding(
          command,
          response.reason,
          candidate.label
        );
        report(kind, key, message, before);
        refused.add(JSON.stringify(candidate.commands));
        break;
      }
      kickingTeamId = kickerAfter(command, point.teamId, kickingTeamId);
      refused = new Set();
      const violations = [
        ...monitor.observe(
          command,
          before,
          response.snapshot,
          !!response.pendingDecision
        ),
        ...decisionOrderViolations(command, pendingBefore, response),
      ];
      for (const v of violations) report("invariant", v.rule, v.message, response.snapshot)
      ;
    }
  }

  const final = game.snapshot();
  const playerStats = game.ctx.matchStats.captureState().players;
  const sides: [TeamTelemetry, TeamTelemetry] = [
    telemetry.team(game.ctx.teams[0].id),
    telemetry.team(game.ctx.teams[1].id),
  ];
  return complete(spec, format, { final, steps, findings, playerStats, sides });
}

function complete(spec: MatchSpec, format: ActiveFormat, played: Played): MatchRecording {
  const { rerolls, coachSeed, inducements } = matchSettings(spec);
  const { final, steps, findings, playerStats, sides } = played;
  if (ranOutOfBudget(final, findings)) {
    const message = `still in ${final.phase} after ${String(steps.length)} commands`;
    findings.push(finding("budget-exhausted", final.phase, message, steps.length - 1, final));
  }
  const teamIndex = (id: string): 0 | 1 => id === final.teams[0]?.id ? 0 : 1;
  const stats: [TeamPlayStats, TeamPlayStats] = [playStats(sides[0]), playStats(sides[1])];
  addPlayerStats(stats, playerStats, teamIndex);
  for (const message of uncreditedTouchdowns(final, playerStats))
    findings.push(finding("invariant", "touchdowns-credited", message, steps.length - 1, final));

  return {
    format: RECORDING_FORMAT,
    version: 1,
    seed: spec.seed,
    coachSeed,
    rosters: spec.rosters,
    coaches: [spec.coaches[0].name, spec.coaches[1].name],
    rerolls,
    lineup: SIM_LINEUP,
    inducements,
    ...(format.gameType !== DEFAULT_GAME_TYPE &&
      format.gameType !== "deathbowl" && { matchFormat: format }),
    steps,
    final: summarize(final),
    findings,
    stats,
    telemetry: sides,
  };
}

export function summarize(snapshot: GameSnapshot): MatchRecording["final"] {
  const [home, away] = snapshot.teams;
  return {
    phase: snapshot.phase,
    score: [
      (home ? snapshot.score[home.id] : undefined) ?? 0,
      (away ? snapshot.score[away.id] : undefined) ?? 0,
    ],
    hash: snapshotHash(snapshot),
  };
}

export function snapshotHash(snapshot: GameSnapshot): string {
  return fnv1a(canonical(snapshot, ["name"]));
}
