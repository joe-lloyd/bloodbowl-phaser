import { test, expect } from "../support/padTest";

test("Build a team: a draft team sells back re-rolls and cheerleaders for the gold", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/build-team/new-team");
  await page.getByTestId("roster-choice-Human").click();
  await page.getByLabel("Go to section").selectOption("Staff");
  const staff = page
    .locator(".hud-slab")
    .filter({ has: page.getByRole("heading", { name: "SIDELINE STAFF" }) });
  const gold = page.getByLabel("Team totals").getByText("Treasury").locator("..").locator("dd");
  const startingGold = await gold.textContent();

  await expect(staff.getByLabel("Remove one Re-Rolls")).toBeDisabled();
  await staff.getByLabel("Add one Re-Rolls").click();
  await staff.getByLabel("Add one Re-Rolls").click();
  await staff.getByLabel("Add one Cheerleaders").click();
  await expect(gold).not.toHaveText(String(startingGold));
  await staff.screenshot({
    path: test.info().outputPath("staff-bought.png"),
  });

  await staff.getByLabel("Remove one Re-Rolls").click();
  await staff.getByLabel("Remove one Re-Rolls").click();
  await staff.getByLabel("Remove one Cheerleaders").click();

  await expect(gold).toHaveText(String(startingGold));
  await expect(staff.getByLabel("Remove one Re-Rolls")).toBeDisabled();
  await expect(staff.getByLabel("Remove one Cheerleaders")).toBeDisabled();
  await staff.screenshot({
    path: test.info().outputPath("staff-removed.png"),
  });
});
