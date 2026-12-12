import {
  currentRound,
  lastRound,
  leaders,
  type Pairing,
  posterGameType,
  roundPairings,
} from "../../../competition/summary";
import type { CompetitionDoc, CompetitionFixture } from "../../../competition/types";
import { GAME_TYPE_LABELS } from "../../../game/variants/gameTypes";

export function stageLabel(competition: CompetitionDoc, fixture: CompetitionFixture) {
  if (fixture.thirdPlace) return "Third place";
  if (competition.type === "tournament" && competition.format === "single-elimination") {
    const remaining = lastRound(competition) - fixture.round;
    if (remaining === 0) return "Final";
    if (remaining === 1) return "Semi-finals";
    if (remaining === 2) return "Quarter-finals";
  }
  return `Round ${String(fixture.round)}`;
}

export function pairingLabel({ home, away }: Pairing) {
  const unknown = "To be decided";
  return `${home?.name ?? unknown} v ${away?.name ?? unknown}`;
}

function withLeader(competition: CompetitionDoc, label: string) {
  const [first] = leaders(competition, 1);
  if (!first) return label;
  const { points } = first.standing;
  return `${label} · ${first.entrant.name} · ${String(points)} ${points === 1 ? "pt" : "pts"}`;
}

function draftLabel(competition: CompetitionDoc) {
  const count = competition.entrants.length;
  const format = (competition.gameTypePool?.length ?? 0) > 1
    ? "Mixed pitches"
    : GAME_TYPE_LABELS[posterGameType(competition)];
  const capacity = competition.online
    ? `${String(count)} of ${String(competition.online.places)} places taken`
    : `${String(count)} ${count === 1 ? "team" : "teams"}`;
  const full = competition.online && count >= competition.online.places;
  return `${full ? "Full" : "Sign-ups open"} · ${capacity} · ${format}`;
}

export function competitionProgress(competition: CompetitionDoc) {
  if (competition.status === "draft") return draftLabel(competition);
  if (competition.status === "complete") {
    if (competition.type === "league") return withLeader(competition, "Season complete");
    const winner = competition.entrants.find(({ id }) => id === competition.championEntrantId);
    return winner ? `Champion · ${winner.name}` : "Tournament complete";
  }
  const round = currentRound(competition);
  if (round === null) return "In progress";
  const games = roundPairings(competition, round).filter(({ fixture }) => !fixture.result?.bye);
  const next = games.find(({ fixture }) => fixture.status !== "complete");
  if (!next) return `Round ${String(round)}`;
  const label = stageLabel(competition, next.fixture);
  if (competition.type === "tournament" && competition.format === "single-elimination") {
    return `${label} · ${pairingLabel(next)}`;
  }
  const played = games.filter(({ fixture }) => fixture.status === "complete").length;
  return withLeader(competition, `${label} · ${String(played)} of ${String(games.length)} played`);
}
