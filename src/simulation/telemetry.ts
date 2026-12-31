import type { Team } from "../types/Team";
import type { ArenaReport, SimulationEvent, SimulationReport } from "../boundary/nativeSimulator";
import { asEventData } from "../boundary/rustHost";
import { EventBus } from "../services/EventBus";
import { teamMateModes } from "../game/rules/throwTeammate";
import type { HeadlessGame } from "../headless/HeadlessGame";
import type { HeadlessCommand, PendingDecision } from "../headless/protocol";
import { type ActionType, GameEventNames } from "../types/events";
import type { Candidate, DecisionPoint } from "./candidates";

export const TALLIES = [
  "turns",
  "turnovers",
  "dodges",
  "failedDodges",
  "rushes",
  "failedRushes",
  "passes",
  "completions",
  "handoffs",
  "interceptions",
  "intercepted",
  "pickups",
  "failedPickups",
  "touchdowns",
  "casualtiesCaused",
  "casualtiesSuffered",
] as const;

export type TallyName = (typeof TALLIES)[number];

export interface Usage {
  readonly tallies: Record<TallyName, number>;
  readonly offered: Record<string, number>;
  readonly chosen: Record<string, number>;
  readonly skills: Record<string, number>;
  readonly rerolls: Record<string, number>;
}

export interface TeamTelemetry extends Usage {
  readonly held: readonly string[];
  readonly actions: Partial<Record<ActionType, number>>;
}

export interface MatchTelemetry {
  readonly decided: (point: DecisionPoint, candidate: Candidate) => void;
  readonly team: (teamId: string) => TeamTelemetry;
  readonly teams: () => TeamTelemetry[];
}

const DECLARE = "declare-action";

export function optionKey(command: HeadlessCommand): string {
  if (command.type === "throw-teammate" && command.mode === "kick") return "throw-teammate:kick";
  if (command.type !== DECLARE) return command.type;
  const replacement = command.blockReplacement ? `:${command.blockReplacement}` : "";
  return `declare:${command.action}${replacement}`;
}

const zeroTallies = (): Record<TallyName, number> => ({
  turns: 0,
  turnovers: 0,
  dodges: 0,
  failedDodges: 0,
  rushes: 0,
  failedRushes: 0,
  passes: 0,
  completions: 0,
  handoffs: 0,
  interceptions: 0,
  intercepted: 0,
  pickups: 0,
  failedPickups: 0,
  touchdowns: 0,
  casualtiesCaused: 0,
  casualtiesSuffered: 0,
});

export const emptyUsage = (): Usage => ({
  tallies: zeroTallies(),
  offered: {},
  chosen: {},
  skills: {},
  rerolls: {},
});

const bump = <Key extends string>(counts: Partial<Record<Key, number>>, key: Key, by = 1) => {
  counts[key] = (counts[key] ?? 0) + by;
};

export function addUsage(into: Usage, from: Usage): void {
  for (const tally of TALLIES) into.tallies[tally] += from.tallies[tally];
  const maps = ["offered", "chosen", "skills", "rerolls"] as const;
  for (const map of maps) {
    const counts = Object.entries(from[map]);
    for (const [key, count] of counts) bump(into[map], key, count);
  }
}

interface Side extends Usage {
  readonly held: string[];
  readonly actions: Partial<Record<ActionType, number>>;
}

interface Sides {
  readonly game?: HeadlessGame;
  readonly bus: HeadlessGame["ctx"]["eventBus"];
  readonly current: () => SimulationEvent | undefined;
  readonly team: (teamId: string | null | undefined) => Side | undefined;
  readonly player: (playerId: string | undefined) => Side | undefined;
}

const count = (side: Side | undefined, tally: TallyName) => {
  if (side) side.tallies[tally]++;
};

const ROLLS = [
  ["Dodge (", "dodges", "failedDodges"],
  ["Rush (", "rushes", "failedRushes"],
] as const;

function rollSide({ game, current, team, player }: Sides, teamId?: string) {
  const state = game?.ctx.gameService.getState();
  return team(teamId) ?? team(current()?.active) ?? player(state?.activePlayer?.id) ?? team(state?.activeTeamId);
}

function watchRolls(sides: Sides): void {
  const { bus } = sides;
  bus.on(GameEventNames.DiceRoll, ({ rollType, teamId, resultState }) => {
    const roll = ROLLS.find(([prefix]) => rollType.startsWith(prefix));
    if (!roll) return;
    const side = rollSide(sides, teamId);
    count(side, roll[1]);
    if (resultState === "failure") count(side, roll[2]);
  });
}

function watchBall({ bus, team, player }: Sides): void {
  bus.on(GameEventNames.PassAttempted, ({ playerId }) => {
    count(player(playerId), "passes");
  });
  bus.on(GameEventNames.PassCompleted, ({ playerId, action }) => {
    count(player(playerId), action === "pass" ? "completions" : "handoffs");
  });
  bus.on(GameEventNames.PassIntercepted, ({ passerId, interceptorId }) => {
    count(player(interceptorId), "interceptions");
    count(player(passerId), "intercepted");
  });
  bus.on(GameEventNames.BallPickup, ({ playerId, success }) => {
    count(player(playerId), "pickups");
    if (!success) count(player(playerId), "failedPickups");
  });
  bus.on(GameEventNames.Touchdown, ({ teamId }) => {
    count(team(teamId), "touchdowns");
  });
}

function watchPlay({ bus, team, player }: Sides): void {
  bus.on(GameEventNames.TurnStarted, ({ teamId }) => {
    count(team(teamId), "turns");
  });
  bus.on(GameEventNames.Turnover, ({ teamId }) => {
    count(team(teamId), "turnovers");
  });
  bus.on(GameEventNames.PlayerCasualtyInflicted, ({ causerId, victimId }) => {
    if (causerId) count(player(causerId), "casualtiesCaused");
    count(player(victimId), "casualtiesSuffered");
  });
  bus.on(GameEventNames.SkillTriggered, ({ playerId, skill }) => {
    const side = player(playerId);
    if (side) bump(side.skills, skill);
  });
  bus.on(GameEventNames.RerollUsed, ({ playerId, source, skill }) => {
    const side = player(playerId);
    if (side) bump(side.rerolls, skill ? `${source}:${skill}` : source);
  });
}

function watchSetups({ game, bus, current, team }: Sides): void {
  bus.on(GameEventNames.SetupConfirmed, (teamId) => {
    const side = team(teamId);
    if (!side) return;
    const fielded = (game?.ctx.gameService.getTeam(teamId)?.players ?? []).filter((p) => p.gridPosition);
    const held = current()?.held ?? fielded.flatMap((p) => p.skills.map((s) => s.type));
    const skills = new Set([...side.held, ...held]);
    side.held.splice(0, side.held.length, ...[...skills].sort());
  });
}

function countReaction(side: Side, pending: PendingDecision | null | undefined, command: HeadlessCommand): void {
  if (pending?.type !== "reaction") return;
  const key = `reaction:${pending.skill}`;
  bump(side.offered, key);
  if (command.type === "use-reaction" && command.accept) bump(side.chosen, key);
}

const kickOnly = (game: HeadlessGame, playerId: string): boolean => {
  const player = game.ctx.gameService.getPlayerById(playerId);
  const modes = player ? teamMateModes(player) : [];
  return modes.length === 1 && modes[0] === "kick";
};

function countedKey({ game }: Sides, command: HeadlessCommand): string {
  if (
    command.type === DECLARE &&
    command.action === "throwTeamMate" &&
    game && kickOnly(game, command.playerId)
  )
    return "declare:throwTeamMate:kick";
  return optionKey(command);
}

function decide(sides: Sides, point: DecisionPoint, candidate: Candidate): void {
  const side = sides.team(point.teamId);
  if (!side) return;
  const offered = new Set(point.candidates.map((option) => countedKey(sides, option.commands[0])));
  const [command] = candidate.commands;
  countChoice(side, { offered, chosen: countedKey(sides, command) }, { command, pending: point.pending });
}

function countChoice(
  side: Side,
  { offered, chosen }: { offered: Iterable<string>; chosen: string },
  { command, pending }: { command: HeadlessCommand; pending?: PendingDecision | null | undefined }
) {
  for (const key of offered) bump(side.offered, key);
  bump(side.chosen, chosen);
  if (command.type === DECLARE) bump(side.actions, command.action);
  countReaction(side, pending, command);
}

function collect(teams: readonly Team[], sources: Pick<Sides, "game" | "bus" | "current">) {
  const sides = new Map<string, Side>(
    teams.map((one) => [
      one.id,
      {
        ...emptyUsage(),
        actions: {},
        held: [],
      },
    ])
  );
  const team = (teamId: string | null | undefined) => (teamId ? sides.get(teamId) : undefined);
  const player = (playerId: string | undefined) =>
    team(teams.find((one) => one.players.some((p) => p.id === playerId))?.id);
  const watched = { ...sources, team, player };
  watchRolls(watched);
  watchBall(watched);
  watchPlay(watched);
  watchSetups(watched);
  return { watched, sides };
}

export function watchMatch(game: HeadlessGame): MatchTelemetry {
  const { watched, sides } = collect(game.ctx.teams, { game, bus: game.ctx.eventBus, current: () => undefined });
  const { team } = watched;
  return {
    decided(point, candidate) {
      decide(watched, point, candidate);
    },
    team: (teamId) => team(teamId) ?? { ...emptyUsage(), actions: {}, held: [] },
    teams: () => [...sides.values()],
  };
}

export function seatTelemetry(teams: readonly Team[], report: SimulationReport | ArenaReport): TeamTelemetry[] {
  const bus = new EventBus();
  let current: SimulationEvent | undefined;
  const { sides } = collect(teams, { bus, current: () => current });
  const seats = [...sides.values()];
  if (seats.length !== report.thinkingMs.length) throw new Error("Wrong number of simulation teams");
  const dispatch = (events: readonly SimulationEvent[]) => {
    for (const event of events) {
      current = event;
      bus.emit(event.name, asEventData(event.name, event.data));
    }
  };
  for (const decision of report.decisions) {
    const first = decision.steps[0];
    const side = seats[decision.team];
    if (!side) throw new Error("Unknown deciding team");
    if (first) countChoice(side, decision, first);
    for (const step of decision.steps) dispatch(step.events);
  }
  return seats;
}

export function nativeTelemetry(teams: readonly Team[], report: SimulationReport): [TeamTelemetry, TeamTelemetry] {
  const [home, away] = seatTelemetry(teams, report);
  if (!home || !away) throw new Error("Missing simulation teams");
  return [home, away];
}
