import type { Page } from "@playwright/test";
import type { CompetitionEntrant, LeagueDoc } from "../../src/competition/types";
import type { Team } from "../../src/types/Team";

export function localEntrants(teams: Team[]): CompetitionEntrant[] {
  return teams.map((team, index) => ({
    id: `local:${team.id}`,
    teamId: team.id,
    ownerUid: null,
    name: team.name,
    rosterName: team.rosterName,
    seed: index + 1,
  }));
}

export async function seedLeagueStorage(
  page: Page,
  season: { teams: unknown[]; league: LeagueDoc }
): Promise<void> {
  await page.evaluate(({ teams, league }) => {
    localStorage.clear();
    localStorage.setItem("bloodbowl_teams", JSON.stringify(teams));
    localStorage.setItem(
      "bloodbowl_competitions",
      JSON.stringify({ [`league:${league.id}`]: league })
    );
  }, season);
}
