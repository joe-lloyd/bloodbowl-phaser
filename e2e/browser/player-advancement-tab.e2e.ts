import { openSavedTeam } from "../../__tests__/utils/e2e-helpers";
import { expect, test } from "../support/padTest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { createTeam, RosterName } from "../../src/types/Team";
import { createPlayer } from "../../src/types/Player";
import { getRosterByRosterName } from "../../src/data/RosterTemplates";

function advancingHumans(spp: number) {
  const team = createTeam("Advancing Humans", RosterName.HUMAN, { primary: 0x1b4e8e, secondary: 0xffffff }, 100_000);
  team.id = "advancing-humans";
  team.advancementMode = "advanced-league";
  team.firstMatchPlayedAt = 1;
  const lineman = fixtureValue(getRosterByRosterName(RosterName.HUMAN).playerTemplates[0]);
  team.players = Array.from({ length: 7 }, (_, index) => createPlayer(lineman, team.id, index + 1, `Human ${String(index + 1)}`));
  fixtureValue(team.players[0]).spp = spp;
  return team;
}

test("Advance a player: skills, development and career share one sheet", async ({ page }) => {
  const team = advancingHumans(14);
  await openSavedTeam(page, team);
  await page.goto(`/build-team/${team.id}/player/${team.id}-player-1`);
  const development = page.getByRole("region", { name: "Development" });
  await expect(development).toBeVisible();
  await expect(page.getByRole("heading", { name: "Career" })).toBeVisible();
  await page.getByTestId("advancement-chosen-primary").click();
  await page.getByLabel("Skill category").selectOption({ index: 1 });
  await page.getByRole("group", { name: "Skill" }).getByRole("button").first().click();
  await page.getByRole("button", { name: "Confirm skill" }).click();

  await expect(development.getByText("8 SPP available")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Skills", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Career" })).toBeVisible();
});

test("Roll a skill on a phone and see it on the roster", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSavedTeam(page, advancingHumans(3));
  const row = page.getByTestId("roster-row-1");
  await row.getByTitle("View player development page").click();
  await page.getByRole("button", { name: "Next player" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Human 2");
  await page.getByRole("button", { name: "Previous player" }).click();
  await page.getByTestId("advancement-random-primary").click();
  await page.getByLabel("Skill category").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Roll two candidates" }).click();
  await expect(page.getByTestId("roll-tray")).toHaveAttribute("data-dice", "landed", { timeout: 30_000 });
  await expect(page.getByTestId("roll-pair")).toHaveCount(2);
  await expect(page.getByTestId("roll-tray")).toBeInViewport();
  const result = page.getByTestId("random-candidate").first();
  const skill = fixtureValue(await result.getAttribute("data-skill"));
  await page.screenshot({ path: test.info().outputPath("tray.png") });
  await result.click();
  await expect(page.getByText(`+ ${skill}`, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to Advancing Humans" }).click();
  await row.getByText(`+ ${skill}`).click();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await expect(row).toContainText("0 SPP");
});
