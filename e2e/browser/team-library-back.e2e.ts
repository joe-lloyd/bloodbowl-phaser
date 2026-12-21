import { expect, test } from "@playwright/test";

test("Build a second team from the grid card and step back through the editor tabs", async ({ page }) => {
  await page.goto("/build-team");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.getByRole("link", { name: /Build a team/ }).click();
  await page.getByTestId("roster-choice-Dwarf").click();
  await page.getByRole("button", { name: /Save draft/ }).click();
  await expect(page).toHaveURL(/\/build-team$/);

  const grid = page.locator(".mn-grid");
  await expect(grid.locator(":scope > *")).toHaveCount(2);
  const addCard = grid.locator(":scope > *").first();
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

test("The editor's back control returns to the Secret teams tab where the roster was picked", async ({ page }) => {
  await page.goto("/build-team/new-team");
  await page.getByRole("tab", { name: "Secret teams", exact: true }).click();
  await expect(page).toHaveURL(/\/build-team\/new-team#secret$/);
  const cards = page.getByRole("list", { name: "Playable secret rosters" }).getByRole("listitem");
  const last = cards.last().locator("[data-testid^='roster-choice-']");
  await last.scrollIntoViewIfNeeded();
  const scroller = page.getByTestId("menu-main");
  const before = await scroller.evaluate((node) => node.scrollTop);
  expect(before).toBeGreaterThan(200);

  await last.click();
  await expect(page).toHaveURL(/\/build-team\/new-team#hire$/);
  await page.getByRole("button", { name: "Back to rosters" }).click();

  await expect(page).toHaveURL(/\/build-team\/new-team#secret$/);
  await expect(page.getByRole("tab", { name: "Secret teams", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => scroller.evaluate((node) => node.scrollTop)).toBeCloseTo(before, -1);
});
