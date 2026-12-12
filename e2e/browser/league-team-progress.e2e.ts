import { fixtureValue } from "../../src/testing/fixtureValue";
import { expect, type Page, test } from "@playwright/test";
import {
  computeStandings,
  generateRoundRobin,
} from "../../src/competition/logic";
import type { LeagueDoc } from "../../src/competition/types";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";
import { queueExpensiveMistakes } from "../../src/game/rules/expensiveMistakes";
import { createReadyMadeTeam } from "../../src/simulation/lineups";
import { RosterName } from "../../src/types/Team";
import { expectNoSideways } from "../../__tests__/utils/e2eLayout";
import { localEntrants, seedLeagueStorage } from "../../__tests__/utils/leagueSeeds";

function season() {
  const teams = (
    [
      [RosterName.HUMAN, "Altdorf Reavers"],
      [RosterName.DWARF, "Karak Hammers"],
      [RosterName.ORC, "Gouged Eye Grinders"],
      [RosterName.SKAVEN, "Skavenblight Scramblers"],
    ] as const
  ).map(([roster, name], index) => {
    const team = createReadyMadeTeam(roster, name, 0x8e1b1b + index * 0x2040);
    team.id = `progress-${String(index)}`;
    team.advancementMode = "advanced-league";
    team.firstMatchPlayedAt = 1;
    return team;
  });

  fixtureValue(teams[0]).treasury = 150_000;
  queueExpensiveMistakes(fixtureValue(teams[0]), "progress:f1");
  fixtureValue(fixtureValue(teams[1]).players[0]).spp = 3;
  const entrants = localEntrants(teams);
  const fixtures = generateRoundRobin(entrants);
  fixtureValue(fixtures[0]).status = "complete";
  fixtureValue(fixtures[0]).result = { homeScore: 2, awayScore: 1, completedAt: 0 };
  const league: LeagueDoc = {
    id: "progress",
    type: "league",
    name: "Progress League",
    organizerUid: null,
    participantUids: [],
    status: "active",
    entrants,
    fixtures,
    standings: computeStandings(entrants, fixtures),
    points: { win: 3, draw: 1, loss: 0 },
    createdAt: 1,
    updatedAt: 1,
  };

  return { teams: teams.slice(0, 2).map((element) => dehydrateTeam(element)), league };
}

async function seed(page: Page) {
  await page.goto("/");
  await seedLeagueStorage(page, season());
}

const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(name), fullPage: true });

for (const device of [
  { label: "desktop", viewport: { width: 1440, height: 900 }, touch: false },
  { label: "phone", viewport: { width: 390, height: 844 }, touch: true },
]) {
  test.describe(`Progress a team after a league game on a ${device.label}`, () => {
    test.use({ viewport: device.viewport, hasTouch: device.touch });
    test("record a score in Rounds and find the result after reloading", async ({ page }) => {
      await seed(page);
      await page.goto("/leagues/progress");
      const rounds = page.getByRole("tab", { name: "Rounds" });
      await rounds.click();
      const fixture = page.getByTestId("next-round-fixture").filter({ hasText: "Karak Hammers" });
      const record = fixture.getByRole("button", { name: "Record result" });
      await expect(fixture.getByRole("spinbutton")).toHaveCount(0);
      await record.click();
      await fixture.getByLabel("Gouged Eye Grinders score").fill("2");
      await page.getByRole("tab", { name: "Overview" }).click();
      await rounds.click();
      await expect(fixture.getByLabel("Gouged Eye Grinders score")).toHaveValue("2");
      await fixture.getByLabel("Karak Hammers score").fill("1");
      await record.click();
      await expect(page.getByTestId("next-round")).toContainText("Round 2");
      await page.reload();
      await rounds.click();
      const completed = page.getByTestId("completed-round");
      await completed.getByRole("button", { name: "Round 1" }).click();
      await expect(completed).toContainText("Gouged Eye Grinders 2–1 Karak Hammers");
      await expectNoSideways(page);
    });

    test("finish a game, return to the league, progress the right team", async ({
      page,
    }) => {
      await seed(page);

      await page.goto(
        "/build-team/progress-0?postMatch=1&returnTo=%2Fleagues%2Fprogress"
      );
      await page.getByRole("button", { name: "Finish post-match" }).click();

      const back = page.getByRole("button", { name: "Back to the league" });
      await back.click();
      await expect(page).toHaveURL(/\/leagues\/progress$/);

      const next = page.getByTestId("league-next");
      await expect(next).toContainText("Gouged Eye Grinders v Karak Hammers");
      const nextBox = await next.boundingBox();
      const standings = await page.getByRole("table", { name: "Standings", exact: true }).boundingBox();
      expect(fixtureValue(nextBox).y).toBeLessThan(fixtureValue(standings).y);
      const development = page.getByRole("tab", { name: "Development" });
      await development.click();
      const yours = page.getByTestId("league-your-teams");
      await expect(yours.getByRole("listitem")).toHaveCount(2);
      const hammers = yours
        .getByRole("listitem")
        .filter({ hasText: "Karak Hammers" });
      await expect(hammers).toContainText("1 player can advance");
      await expect(
        yours.getByRole("listitem").filter({ hasText: "Gouged Eye Grinders" })
      ).toHaveCount(0);

      await expectNoSideways(page);
      await shot(page, `${device.label}-1-league-your-teams.png`);

      await page
        .getByRole("button", { name: "Progress team: Karak Hammers" })
        .click();
      await expect(page).toHaveURL(
        /\/build-team\/progress-1\?returnTo=%2Fleagues%2Fprogress$/
      );
      await page.getByRole("tab", { name: "Details", exact: true }).click();
      await expect(page.getByLabel("Team Name")).toHaveValue("Karak Hammers");
      await expect(page.getByRole("button", { name: "Cancel" })).toHaveCount(0);
      await page.getByRole("tab", { name: "Players", exact: true }).click();
      await expectNoSideways(page);
      await shot(page, `${device.label}-2-team-page.png`);

      await page.getByTestId("roster-row-1").getByTitle("View player development page").click();
      await expect(page).toHaveURL(
        /\/build-team\/progress-1\/player\/[^?]+\?returnTo=%2Fleagues%2Fprogress$/
      );
      await shot(page, `${device.label}-3-player-page.png`);
      await page
        .getByRole("button", { name: "Back to Manage Team" })
        .first()
        .click();
      await page.getByRole("button", { name: "Back to the league" }).click();
      await expect(page).toHaveURL(/\/leagues\/progress$/);
      await development.click();
      await expect(yours).toBeVisible();
    });
  });
}
