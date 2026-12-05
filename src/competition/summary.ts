import { competitionGameTypes } from "./fixtureContext";
import { fixtureInOpenRound } from "./schedule";
import type {
  CompetitionDoc,
  CompetitionEntrant,
  CompetitionFixture,
  Standing,
} from "./types";
import type { GameType } from "../game/variants/gameTypes";

export interface Leader {
  entrant: CompetitionEntrant;
  standing: Standing;
}

export interface Pairing {
  fixture: CompetitionFixture;
  home: CompetitionEntrant | undefined;
  away: CompetitionEntrant | undefined;
}

export interface NextMatch extends Pairing {
  competition: CompetitionDoc;
}

const entrantOf = (competition: CompetitionDoc, id: string | null) =>
  competition.entrants.find((entrant) => entrant.id === id);

const pairing = (
  competition: CompetitionDoc,
  fixture: CompetitionFixture
): Pairing => ({
  fixture,
  home: entrantOf(competition, fixture.homeEntrantId),
  away: entrantOf(competition, fixture.awayEntrantId),
});

export function leaders(competition: CompetitionDoc, count: number): Leader[] {
  return competition.standings
    .slice(0, count)
    .map((standing) => ({
      standing,
      entrant: entrantOf(competition, standing.entrantId),
    }))
    .filter((row): row is Leader => row.entrant !== undefined);
}

export function currentRound(competition: CompetitionDoc): number | null {
  const open = competition.fixtures.filter(
    (fixture) => fixture.status !== "complete"
  );
  if (open.length === 0) return null;
  return Math.min(...open.map((fixture) => fixture.round));
}

export function roundPairings(
  competition: CompetitionDoc,
  round: number
): Pairing[] {
  return competition.fixtures
    .filter((fixture) => fixture.round === round)
    .sort((a, b) => a.order - b.order)
    .map((fixture) => pairing(competition, fixture));
}

export function lastRound(competition: CompetitionDoc): number {
  return Math.max(0, ...competition.fixtures.map((fixture) => fixture.round));
}

const coachedBy = (
  entrant: CompetitionEntrant | undefined,
  uid: string | null
): boolean =>
  entrant !== undefined &&
  !entrant.computerCoached &&
  !entrant.withdrawn &&
  (entrant.ownerUid === null || entrant.ownerUid === uid);

function readyMatch(
  competition: CompetitionDoc,
  isOurs: (entrant: CompetitionEntrant | undefined) => boolean
): NextMatch | null {
  if (competition.status !== "active") return null;
  const ready = competition.fixtures
    .filter(
      (fixture) =>
        fixture.status === "ready" && fixtureInOpenRound(competition, fixture)
    )
    .sort((a, b) => a.round - b.round || a.order - b.order)
    .map((fixture) => pairing(competition, fixture))
    .find((match) => isOurs(match.home) || isOurs(match.away));
  return ready ? { ...ready, competition } : null;
}

export function nextMatch(
  competitions: readonly CompetitionDoc[],
  uid: string | null
): NextMatch | null {
  for (const competition of competitions) {
    const ready = readyMatch(competition, (entrant) => coachedBy(entrant, uid));
    if (ready) return ready;
  }
  return null;
}

export function teamNextMatch(
  competition: CompetitionDoc,
  teamId: string
): NextMatch | null {
  return readyMatch(
    competition,
    (entrant) =>
      entrant?.teamId === teamId &&
      !entrant.computerCoached &&
      !entrant.withdrawn
  );
}

export function posterGameType(competition: CompetitionDoc): GameType {
  const [first] = competition.gameTypePool ?? competitionGameTypes(competition);
  return first ?? "sevens";
}
