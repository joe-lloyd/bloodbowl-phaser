import { expect, test } from "@playwright/test";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { createTeam, RosterName } from "../../src/types/Team";
import { createPlayer } from "../../src/types/Player";
import { getRosterByRosterName } from "../../src/data/RosterTemplates";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";

test("Advance a player: the sheet stays on Development after the skill is taken", async ({ page }) => {
  const team = createTeam("Advancing Humans", RosterName.HUMAN, { primary: 0x1b4e8e, secondary: 0xffffff }, 100_000);
  team.id = "advancing-humans";
  team.advancementMode = "advanced-league";
  team.firstMatchPlayedAt = 1;
  const lineman = fixtureValue(getRosterByRosterName(RosterName.HUMAN).playerTemplates[0]);
  team.players = Array.from({ length: 7 }, (_, index) => createPlayer(lineman, team.id, index + 1, `Human ${String(index + 1)}`));
  fixtureValue(team.players[0]).spp = 14;
  await page.goto("/build-team");
  await page.evaluate((stored) => {
    localStorage.setItem("bloodbowl_teams", JSON.stringify([stored]));
  }, dehydrateTeam(team));

  await page.goto(`/build-team/${team.id}/player/${team.id}-player-1`);
  const development = page.getByRole("tab", { name: "Development", exact: true });
  await expect(development).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("advancement-chosen-primary").click();
  await page.getByLabel("Skill category").selectOption({ index: 1 });
  await page.getByRole("group", { name: "Skill" }).getByRole("button").first().click();
  await page.getByRole("button", { name: "Confirm skill" }).click();

  await expect(page.getByText("8 SPP available")).toBeVisible();
  await expect(development).toHaveAttribute("aria-selected", "true");
});
