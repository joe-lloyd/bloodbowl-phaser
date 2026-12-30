import { getTeamById, saveTeam } from "../game/managers/TeamManager";
import { ownLocalTeam } from "./teamRefs";
import { foldMatchSummaryIntoCareers } from "../game/progression/careerStats";
import { recordPendingDevelopment } from "../game/progression/postMatch";
import { startingFormat } from "../game/variants/startingFormat";
import { type IRNGService, RNGService } from "../services/rng/RNGService";
import type { MatchStats } from "../game/progression/MatchStats";
import { type GameState, GamePhase } from "../types/GameState";
import { type Player, PlayerStatus } from "../types/Player";
import { type Team } from "../types/Team";
import { type ManagementReport, manageComputerTeam } from "./computerTeams";
import {
  keepRecordedResult,
  recordCompetitionFixture,
} from "./resultRecording";
import {
  type CompetitionDoc,
  type CompetitionFixture,
} from "./types";
import { fixtureContext } from "./fixtureContext";
import { carriesInjuries } from "../game/rules/injuryRules";
import { keepPreMatchInjuries } from "../game/rules/leagueRoster";
import { fixturePaysWinnings, stalledSides } from "../game/rules/winnings";

export interface SimulatedFixture {
  fixture: CompetitionFixture;
  competition: CompetitionDoc;

  teams: { home: Team; away: Team };

  casualties: { team: Team; player: Player }[];

  sppEarned: Record<string, number>;

  management: ManagementReport[];
}

export interface SimulationOptions {
  seed?: number;

  rng?: Pick<IRNGService, "rollDie">;
}

const isOut = (player: Player) =>
  player.status === PlayerStatus.INJURED || player.status === PlayerStatus.DEAD;

function computerEntrant(competition: CompetitionDoc, id: string | null) {
  const entrant = competition.entrants.find((candidate) => candidate.id === id);
  return entrant?.computerCoached && !entrant.withdrawn ? entrant : undefined;
}

export function simulatableFixtures(
  competition: CompetitionDoc
): CompetitionFixture[] {
  return competition.fixtures.filter(
    (fixture) =>
      fixture.status === "ready" &&
      Boolean(computerEntrant(competition, fixture.homeEntrantId)) &&
      Boolean(computerEntrant(competition, fixture.awayEntrantId))
  );
}

export function currentRound(competition: CompetitionDoc): number | undefined {
  const open = competition.fixtures.filter(
    (fixture) => fixture.status !== "complete"
  );
  return open.length > 0
    ? Math.min(...open.map((fixture) => fixture.round))
    : undefined;
}

function fixtureTeams(
  competition: CompetitionDoc,
  fixtureId: string
): { home: Team; away: Team } {
  const fixture = simulatableFixtures(competition).find(
    (candidate) => candidate.id === fixtureId
  );
  if (!fixture) {
    throw new Error(
      "Only a ready game between two computer teams is simulated."
    );
  }
  const load = (entrantId: string | null) => {
    const entrant = computerEntrant(competition, entrantId);
    if (!entrant) {
      throw new Error("The fixture's computer entrant is missing.");
    }
    const team = ownLocalTeam(entrant);
    if (!team) throw new Error(`${entrant.name} is not in this library.`);
    return team;
  };
  const home = load(fixture.homeEntrantId);
  const away = load(fixture.awayEntrantId);
  return { home, away };
}

function awardMvps(
  tracker: MatchStats,
  teams: Team[],
  rng: Pick<IRNGService, "rollDie">
): void {
  for (const team of teams) {
    const nominees = tracker.getEligibleMvpPlayers(team.id).slice(0, 6);
    if (nominees.length > 0)
      tracker.awardMvp(team.id, nominees, rng.rollDie(nominees.length));
  }
}

function bySide(
  tally: Record<string, number>,
  home: Team,
  away: Team
): { home: number; away: number } {
  return { home: tally[home.id] ?? 0, away: tally[away.id] ?? 0 };
}


export function prepareFixture(competition: CompetitionDoc, fixtureId: string, options: SimulationOptions) {
  const { home, away } = fixtureTeams(competition, fixtureId);
  const beforeMatch = structuredClone([home, away]);
  const seed = options.seed ?? Math.floor(Math.random() * 2 ** 31);
  const rng = options.rng ?? new RNGService(seed);
  const context = fixtureContext({ competition, fixtureId, playedVia: "simulated" });

  const sittingOut = new Set(
    beforeMatch.flatMap((team) => team.players.filter((player) => isOut(player)).map((player) => player.id))
  );
  const opening = {
    seed,
    teams: structuredClone([home, away] satisfies [Team, Team]),
    startingPhase: GamePhase.SETUP,
    progressionEnabled: true,
    knockout: context.knockout,
    paysWinnings: fixturePaysWinnings(context),
    competition: true,
    ...startingFormat(
      { gameType: context.gameType },
      () => (rng.rollDie(6) - 1) / 6
    ),
  };
  return { fixtureId, home, away, beforeMatch, seed, rng, context, sittingOut, opening };
}

interface PlayedFixture {
  teams: { home: Team; away: Team };
  state: GameState;
  tracker: MatchStats;
}

async function manageSettledTeams(options: {
  teams: Team[];
  state: GameState;
  tracker: MatchStats;
  beforeMatch: Team[];
  matchId: string;
  rng: Pick<IRNGService, "rollDie">;
}): Promise<ManagementReport[]> {
  const { teams, state, tracker, beforeMatch, matchId, rng } = options;
  const reports: ManagementReport[] = [];
  for (const team of teams) {
    recordPendingDevelopment(team, matchId, state.raisedDead?.[team.id], {
      leagueFixture: state.paysWinnings === true,
      playedIds: new Set(tracker.getEligibleMvpPlayers(team.id)),
    });
    keepRecordedResult(team);
    if (!carriesInjuries(team, true)) {
      keepPreMatchInjuries(
        team,
        beforeMatch.find((before) => before.id === team.id)
      );
    }
    await saveTeam(team);

    const stored = getTeamById(team.id);
    if (!stored) throw new Error(`Stored team ${team.id} disappeared during fixture settlement.`);
    const report = manageComputerTeam(stored, rng);
    await saveTeam(stored);
    reports.push(report);
  }
  return reports;
}

export async function settleFixture(
  prepared: ReturnType<typeof prepareFixture>,
  { teams, state, tracker }: PlayedFixture
): Promise<SimulatedFixture> {
  const { home, away, fixtureId, seed, beforeMatch, sittingOut, context, rng } = prepared;
  if (state.phase !== GamePhase.GAME_OVER) {
    throw new Error(
      `${home.name} v ${away.name} did not finish (${state.phase}).`
    );
  }

  const penalties = state.result?.penalties;
  const fanFactors = state.fanFactors;
  const score = bySide(state.score, home, away);
  const updated = await recordCompetitionFixture(
    {
      context,
      homeScore: score.home,
      awayScore: score.away,
      progressedTeams: teams,
      ...(penalties && { penalties: bySide(penalties, home, away) }),
      options: {
        ...(fanFactors && { fanFactors: bySide(fanFactors, home, away) }),
        stalled: stalledSides(state.stallingPlayerIds, teams.home, teams.away),
      },
    }
  );

  const both = [teams.home, teams.away];
  awardMvps(tracker, both, rng);
  const summary = tracker.applySpp(
    both,
    state.result?.reason === "concession"
      ? state.result.concedingTeamId
      : undefined
  );
  foldMatchSummaryIntoCareers(both, summary);
  const sppEarned = Object.fromEntries(
    summary.players.map((stats) => [stats.playerId, stats.sppEarned])
  );
  const management = await manageSettledTeams({
    teams: both, state, tracker, beforeMatch, matchId: `match-${String(seed)}`, rng,
  });
  const fixture = updated.fixtures.find((candidate) => candidate.id === fixtureId);
  if (!fixture) throw new Error(`Fixture ${fixtureId} disappeared during settlement.`);

  return {
    casualties: both.flatMap((team) =>
      team.players
        .filter((player) => isOut(player))
        .filter((player) => !sittingOut.has(player.id))
        .map((player) => ({ team, player }))
    ),
    fixture,
    competition: updated,
    teams,
    sppEarned,
    management,
  };
}
