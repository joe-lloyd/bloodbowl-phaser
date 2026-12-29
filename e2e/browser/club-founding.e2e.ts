import { expect, test } from "../support/padTest";

test("Found a club on a phone after reconsidering the roster", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/clubs/new");
  await page.getByLabel("Club name").fill("North Bank");
  const search = page.getByRole("searchbox", { name: "Search rosters" });
  await search.fill("Dwarf");
  await page.getByTestId("roster-choice-Chaos Dwarf").click();
  const confirm = page.getByRole("dialog", { name: "Found a club" });
  await expect(confirm).toContainText("Chaos Dwarf");
  await confirm.getByRole("button", { name: "Go back" }).click();
  await expect(search).toHaveValue("Dwarf");
  await page.getByTestId("roster-choice-Dwarf").click();
  await confirm.getByRole("button", { name: "Found club" }).click();
  await expect(page).toHaveURL(/\/build-team\/team-/);
  await page.goto("/clubs");
  const saved = page.getByTestId("team-card");
  await expect(saved).toHaveCount(1);
  await expect(saved).toContainText("North Bank");
  await expect(saved).toContainText("Dwarf");
  await expect(saved).not.toContainText("Chaos Dwarf");
});
