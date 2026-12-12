import { fixtureValue } from "../../src/testing/fixtureValue";
import { expect, type Page, test } from "@playwright/test";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";
import { createReadyMadeTeam } from "../../src/simulation/lineups";
import { RosterName } from "../../src/types/Team";

async function showRules(page: Page, type: string) {
  if (type === "leagues") await page.getByRole("button", { name: "Rules", exact: true }).click();
}

for (const type of ["leagues", "tournaments"]) {
  test(`Create a competition: ${type} save the organizer's dated NAF choice`, async ({ page }) => {
    const teams = [RosterName.HUMAN, RosterName.ORC].map((roster) =>
      dehydrateTeam(createReadyMadeTeam(roster, `${roster} rules test`, 1))
    );
    await page.addInitScript((teams) => {
      localStorage.setItem("bloodbowl_teams", JSON.stringify(teams));
    }, teams);
    await page.goto(`/${type}/new`);
    await expect(
      page.getByRole("combobox", { name: "Sevens rules", exact: true })
    ).toHaveValue("gw-2025");
    await page.getByLabel("Name", { exact: true }).fill("NAF rules test");
    await page
      .getByRole("combobox", { name: "Sevens rules", exact: true })
      .selectOption("naf-sevens-2026-09-26");
    for (const team of teams) {
      await page.getByRole("button", { name: new RegExp(team.name) }).click();
    }
    await page.getByRole("button", { name: "Generate competition" }).click();
    await expect(page).toHaveURL(new RegExp(`/${type}/(?:league|tournament)-`));
    await showRules(page, type);
    await expect(
      page.getByText("GW 2025 Sevens + NAF rulings, 26 Sep 2026", {
        exact: false,
      })
    ).toBeVisible();
    const id = fixtureValue(new URL(page.url()).pathname.split("/").pop());
    expect(
      await page.evaluate(
        ({ type, id }) =>
          JSON.parse((localStorage.getItem("bloodbowl_competitions"))!)[
            `${type === "leagues" ? "league" : "tournament"}:${id}`
          ].ruleset,
        { type, id }
      )
    ).toBe("naf-sevens-2026-09-26");
    await page.screenshot({
      path: test.info().outputPath(`${type}-rules.png`),
    });
  });
}
