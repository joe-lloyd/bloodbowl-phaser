import { expect, type Page, test } from "@playwright/test";
import { computeStandings, generateRoundRobin } from "../../src/competition/logic";
import type { CompetitionEntrant, CompetitionFixture, LeagueDoc } from "../../src/competition/types";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";
import { createReadyMadeTeam } from "../../src/simulation/lineups";
import { RosterName } from "../../src/types/Team";

const ROSTERS = [
  [RosterName.HUMAN, "Altdorf Reavers"],
  [RosterName.ORC, "Gouged Eye Grinders"],
  [RosterName.SKAVEN, "Skavenblight Scramblers"],
  [RosterName.DWARF, "Karak Hammers"],
] as const;

const play = (game: CompetitionFixture) => {
  game.status = "complete";
  game.result = { homeScore: 2, awayScore: 1, completedAt: 0 };
};

function finishedSeason() {
  const teams = ROSTERS.map(([roster, name], index) => {
    const team = createReadyMadeTeam(roster, name, 0x8e1b1b + index * 0x2040);
    team.id = `off-season-${String(index)}`;
    team.treasury = 200_000;
    return team;
  });
  const entrants: CompetitionEntrant[] = teams.map((team, index) => ({
    id: `local:${team.id}`,
    teamId: team.id,
    ownerUid: null,
    name: team.name,
    rosterName: team.rosterName,
    seed: index + 1,
  }));
  const fixtures = generateRoundRobin(entrants);
  for (const fixture of fixtures) play(fixture);
  const league: LeagueDoc = {
    id: "off-season",
    type: "league",
    name: "Reikland League",
    organizerUid: null,
    participantUids: [],
    status: "complete",
    entrants,
    fixtures,
    standings: computeStandings(entrants, fixtures),
    points: { win: 3, draw: 1, loss: 0 },
    createdAt: 1,
    updatedAt: 1,
  };
  return { teams: teams.map((team) => dehydrateTeam(team)), league };
}

async function openFinishedLeague(page: Page) {
  await page.goto("/build-team");
  await page.evaluate(({ teams, league }) => {
    localStorage.clear();
    localStorage.setItem("bloodbowl_teams", JSON.stringify(teams));
    localStorage.setItem("bloodbowl_competitions", JSON.stringify({ [`league:${league.id}`]: league }));
  }, finishedSeason());
  await page.goto("/leagues/off-season");
  await expect(page.getByRole("heading", { name: "Season end", exact: true })).toBeVisible();
}

async function expectNoSideways(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

const redraftButtons = (page: Page) => page.getByRole("button", { name: "Redraft", exact: true });

for (const device of [
  { label: "desktop", viewport: { width: 1440, height: 900 }, touch: false },
  { label: "phone", viewport: { width: 390, height: 844 }, touch: true },
]) {
  test.describe(`Run a league's off-season on a ${device.label}`, () => {
    test.use({ viewport: device.viewport, hasTouch: device.touch });

    test("start the play-offs from the top four", async ({ page }) => {
      await openFinishedLeague(page);

      await page.getByRole("button", { name: "Start the play-offs" }).click();
      await expect(page).toHaveURL(/\/tournaments\//);
      await expect(page.getByRole("heading", { name: "Reikland League play-offs" })).toBeVisible();
      await expectNoSideways(page);
      await page.screenshot({ path: test.info().outputPath(`${device.label}-play-offs.png`), fullPage: true });

      await page.goto("/leagues/off-season");
      await expect(page.getByRole("button", { name: "Go to the play-offs" })).toBeVisible();
    });

    test("redraft every team, then start season 2", async ({ page }) => {
      await openFinishedLeague(page);
      const shot = (name: string) =>
        page.screenshot({ path: test.info().outputPath(`${device.label}-${name}.png`), fullPage: true });
      await shot("1-finished");

      await page.getByRole("button", { name: "Start the off-season" }).click();
      await expect(redraftButtons(page)).toHaveCount(4);
      await expect(page.getByRole("button", { name: "Start season 2" })).toBeDisabled();
      await shot("2-off-season");

      await redraftButtons(page).first().click();
      await expect(page.getByRole("heading", { name: "Redraft Altdorf Reavers" })).toBeVisible();
      await expect(page.getByText("capped at 780k")).toBeVisible();
      await expectNoSideways(page);
      await shot("3-redraft");

      await page.getByRole("button", { name: "Confirm the redraft" }).click();
      await expect(redraftButtons(page)).toHaveCount(3);
      for (const left of [3, 2, 1]) {
        await redraftButtons(page).first().click();
        await page.getByRole("button", { name: "Confirm the redraft" }).click();
        await expect(redraftButtons(page)).toHaveCount(left - 1);
      }
      await shot("4-all-redrafted");

      await page.getByRole("button", { name: "Start season 2" }).click();
      await expect(page).toHaveURL(/\/leagues\/league-/);
      await expect(page.getByRole("heading", { name: "Reikland League, season 2" })).toBeVisible();
      await expectNoSideways(page);
      await shot("5-season-2");
    });
  });
}
