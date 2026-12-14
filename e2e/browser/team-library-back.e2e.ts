import { expect, test } from "@playwright/test";

test("Build a second team from the grid card and step back through the editor tabs", async ({
  page,
}) => {
  page.on("dialog", (dialog) => void dialog.accept());
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/build-team");
  await page.getByRole("link", { name: /Build a team/ }).click();
  await page.getByTestId("roster-choice-Dwarf").click();
  await page.getByRole("button", { name: /Save draft/ }).click();
  await expect(page).toHaveURL(/\/build-team$/);

  const grid = page.locator(".mn-grid");
  await expect(grid.locator(":scope > *")).toHaveCount(2);
  const addCard = grid.locator(":scope > *").last();
  await expect(addCard).toContainText("Build a team");
  await expect(page.locator(".mn-library-head").getByRole("link", { name: /Build a team/ })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("library-grid.png") });

  await addCard.getByRole("link").click();
  const rosterTabs = page.getByRole("tablist", { name: "Roster categories" });
  await page.getByRole("tab", { name: "Additional", exact: true }).click();
  await expect(page).toHaveURL(/\/build-team\/new-team#additional$/);
  await page.getByRole("tab", { name: "Standard", exact: true }).click();
  await page.getByTestId("roster-choice-Orc").click();

  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  await expect(page).toHaveURL(/\/build-team\/new-team#hire$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("New Team");
  await expect(page.getByTestId("library-detail")).toHaveText("Orc");
  await tab("Details").click();
  await expect(page).toHaveURL(/#details$/);
  await page.screenshot({ path: test.info().outputPath("editor-details.png") });

  await page.goBack();
  await expect(tab("Hire")).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(rosterTabs).toBeVisible();
  await expect(tab("Standard")).toHaveAttribute("aria-selected", "true");
  await page.goForward();
  await expect(tab("Hire")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("library-detail")).toHaveText("Orc");
});
