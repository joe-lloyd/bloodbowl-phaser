import { simulateDeathbowl, simulatorEnvironment } from "../../../src/boundary/nativeSimulator";
import { DEATHBOWL_FORMAT } from "../../../src/game/variants/activeMatch";
import { seatTelemetry } from "../../../src/simulation/telemetry";
import { simulationCoach } from "../../../src/simulation/commands/shared";
import { getStandardRosterNames } from "../../../src/data/RosterTemplates";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import { BUDGETS, type SearchBudget, createSearchCoach, withoutDeadline } from "../../../src/simulation/ai/search";
import type { Coach } from "../../../src/simulation/coach";
import { FOUR_SEAT_LIMIT, type FourRosters, fourSeatTeams, runFourSeatMatch } from "../../../src/simulation/fourSeat";
import { runMatch, seededFormat } from "../../../src/simulation/runMatch";
import { stabilizeIds } from "../../../src/headless/createHeadlessGame";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { GAME_TYPES, type GameType } from "../../../src/game/variants/gameTypes";
import { GamePhase } from "../../../src/types/GameState";
import { RosterName, type Team } from "../../../src/types/Team";
import { labInventory } from "../policy-lab/teams";
import type { CoverageCoach, CoveragePlay, PlayedMatch } from "./model";

const COVERAGE_GAME_TYPES = [...GAME_TYPES, "deathbowl"] as const;

export type CoverageGameType = (typeof COVERAGE_GAME_TYPES)[number];

export function coverageGameTypeOf(value: string): CoverageGameType {
  const known = COVERAGE_GAME_TYPES.find((type) => type === value);
  if (!known) throw new Error(`unknown game type "${value}" (${COVERAGE_GAME_TYPES.join(" | ")})`);
  return known;
}

const ROSTERS = getStandardRosterNames();

export function pairingFor(seed: number): [RosterName, RosterName] {
  const count = ROSTERS.length;
  const home = seed % count;
  const away = (home + 1 + (Math.floor(seed / count) % (count - 1))) % count;
  return [ROSTERS[home] ?? RosterName.HUMAN, ROSTERS[away] ?? RosterName.ORC];
}

const seatsApart = (stride: number, count: number) =>
  [1, 2, 3].every((seat) => (seat * stride) % count !== 0);

export function deathbowlTableFor(seed: number): FourRosters {
  const count = ROSTERS.length;
  const strides = Array.from({ length: count - 1 }, (_, i) => i + 1).filter((stride) => seatsApart(stride, count));
  const stride = strides[Math.floor(seed / count) % strides.length] ?? 1;
  const at = (seat: number) => ROSTERS[(seed + seat * stride) % count] ?? RosterName.HUMAN;
  return [at(0), at(1), at(2), at(3)];
}

const hardAt = (samples: number): SearchBudget => ({
  ...withoutDeadline(BUDGETS.hard),
  samples,
  deathbowl: { ...BUDGETS.hard.deathbowl, samples },
});

const coachFor = (coach: CoverageCoach): Coach =>
  coach.level === "planner"
    ? createPlannerCoach()
    : createSearchCoach({ budget: hardAt(coach.samples) });

function settingsFor(coach: CoverageCoach) {
  return coach.level === "planner"
    ? coach
    : { level: coach.level, shape: { samples: coach.samples } };
}

function twoTeamCoach(coach: CoverageCoach): Coach {
  return simulationCoach(coachFor(coach), settingsFor(coach));
}

type DevelopedTeam = (roster: RosterName, seed: number) => Team;

function developedTeams(gameType: GameType): DevelopedTeam {
  const byRoster = new Map<string, Team[]>();
  for (const { arm, team } of labInventory(gameType))
    if (arm !== "base") byRoster.set(team.rosterName, [...(byRoster.get(team.rosterName) ?? []), team]);
  return (roster, seed) => {
    const teams = byRoster.get(roster) ?? [];
    const team = teams[Math.floor(seed / ROSTERS.length) % teams.length];
    if (!team) throw new Error(`no developed ${roster} team in ${gameType}`);
    return structuredClone(team);
  };
}

const developedGame = (gameType: GameType, seed: number, teams: readonly [Team, Team]) =>
  new HeadlessGame({
    seed,
    teams: [stabilizeIds(teams[0], "team1"), stabilizeIds(teams[1], "team2")],
    startingPhase: GamePhase.SETUP,
    format: seededFormat(gameType, seed),
  });

interface TwoTeamMatch {
  readonly gameType: GameType;
  readonly coach: CoverageCoach;
  readonly developed: DevelopedTeam | null;
}

async function twoTeamMatch({ gameType, coach, developed }: TwoTeamMatch, seed: number): Promise<PlayedMatch> {
  const rosters = pairingFor(seed);
  const recording = await runMatch({
    seed,
    rosters,
    coaches: [twoTeamCoach(coach), twoTeamCoach(coach)],
    gameType,
    ...(developed && {
      game: developedGame(gameType, seed, [developed(rosters[0], seed), developed(rosters[1], seed)]),
    }),
  });
  return {
    gameType,
    seed,
    completed: recording.final.phase === GamePhase.GAME_OVER,
    teams: (recording.telemetry ?? []).map((telemetry, side) => ({
      roster: rosters[side === 0 ? 0 : 1],
      telemetry,
    })),
  };
}

async function playDeathbowl(rosters: FourRosters, coach: CoverageCoach, seed: number) {
  if (simulatorEnvironment().BB_SIM_ENGINE === "typescript") {
    return runFourSeatMatch({
      seed,
      rosters,
      coaches: [coachFor(coach), coachFor(coach), coachFor(coach), coachFor(coach)],
    });
  }
  const teams = fourSeatTeams({ rosters });
  const settings = settingsFor(coach);
  const report = await simulateDeathbowl({
    start: { ...DEATHBOWL_FORMAT, teams, seed, startingPhase: GamePhase.SETUP },
    coaches: [settings, settings, settings, settings],
    seed,
    report: "match",
    limit: FOUR_SEAT_LIMIT,
  });
  return { final: report.final, telemetry: seatTelemetry(teams, report) };
}

async function deathbowlMatch(coach: CoverageCoach, seed: number): Promise<PlayedMatch> {
  const rosters = deathbowlTableFor(seed);
  const run = await playDeathbowl(rosters, coach, seed);
  return {
    gameType: "deathbowl",
    seed,
    completed: run.final.phase === GamePhase.GAME_OVER,
    teams: run.telemetry.map((telemetry, seat) => ({
      roster: rosters[seat] ?? "unknown",
      telemetry,
    })),
  };
}

export function coverageMatches(
  gameType: CoverageGameType,
  { coach, teams }: CoveragePlay
): (seed: number) => Promise<PlayedMatch> {
  if (gameType !== "deathbowl") {
    const match = { gameType, coach, developed: teams === "developed" ? developedTeams(gameType) : null };
    return (seed) => twoTeamMatch(match, seed);
  }
  if (teams === "developed") throw new Error("Deathbowl coverage plays starting rosters only");
  return (seed) => deathbowlMatch(coach, seed);
}
