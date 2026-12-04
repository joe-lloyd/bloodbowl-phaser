import { fixtureContext } from "../../src/competition/fixtureContext";
import { homeLeagueOf } from "../../src/competition/homeLeague";
import { getCompetition } from "../../src/competition/repository";
import { recordCompetitionFixture } from "../../src/competition/resultRecording";
import type { CompetitionFixture, CompetitionType } from "../../src/competition/types";
import { getTeamById, saveTeam } from "../../src/game/managers/TeamManager";

async function clearPostGame(clubId: string): Promise<void> {
  const club = getTeamById(clubId);
  if (!club) return;
  club.pendingDevelopment = [];
  await saveTeam(club);
}

function clubSide(fixture: CompetitionFixture, clubEntrantId: string | undefined): "home" | "away" {
  return fixture.awayEntrantId === clubEntrantId ? "away" : "home";
}

export async function playOut(type: CompetitionType, id: string, clubId: string): Promise<number> {
  let played = 0;
  for (let guard = 0; guard < 80; guard++) {
    const competition = await getCompetition(type, id);
    if (!competition) throw new Error(`${type} ${id} is missing`);
    const fixture = competition.fixtures
      .filter((candidate) => candidate.status === "ready")
      .sort((a, b) => a.round - b.round)[0];
    if (!fixture) return played;
    const clubEntrant = competition.entrants.find((entrant) => entrant.teamId === clubId)?.id;
    const winner = clubSide(fixture, clubEntrant);
    await recordCompetitionFixture({
      context: fixtureContext({ competition, fixtureId: fixture.id, playedVia: "reported" }),
      homeScore: winner === "home" ? 2 : 0,
      awayScore: winner === "away" ? 2 : 0,
    });
    await clearPostGame(clubId);
    played++;
  }
  throw new Error(`${type} ${id} did not finish`);
}

export function seasonIds(clubId: string): { leagueId: string | undefined; playOffsId: string | undefined } {
  const club = getTeamById(clubId);
  if (!club) throw new Error("club missing");
  const league = homeLeagueOf(club);
  return { leagueId: league.leagueId, playOffsId: league.playOffsId };
}
