import { expect, type Page, test } from "@playwright/test";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";
import { createReadyMadeTeam } from "../../src/simulation/lineups";
import { RosterName } from "../../src/types/Team";

const TEAM_ID = "roster-reorder";

async function openTeam(page: Page) {
  const team = createReadyMadeTeam(RosterName.HUMAN, "Altdorf Reavers", 0x8e1b1b);
  team.id = TEAM_ID;
  await page.goto("/build-team");
  await page.evaluate((saved) => {
    localStorage.clear();
    localStorage.setItem("bloodbowl_teams", JSON.stringify([saved]));
  }, dehydrateTeam(team));
  await page.goto(`/build-team/${TEAM_ID}`);
  await expect(page.getByTestId("roster-row-1")).toBeVisible();
}

const nameAt = (page: Page, slot: number) =>
  page.getByTestId(`roster-row-${String(slot)}`).getByTitle("View player development page");

async function names(page: Page, count: number) {
  const found: string[] = [];
  for (let slot = 1; slot <= count; slot++) {
    const name = nameAt(page, slot);
    found.push((await name.count()) ? ((await name.textContent()) ?? "") : "-");
  }
  return found;
}

async function dragGrip(page: Page, from: number, to: number) {
  await page.getByTestId(`roster-row-${String(from)}`).evaluate((el) => {
    el.scrollIntoView({ block: "start" });
  });
  const grip = await page.getByTestId(`roster-row-${String(from)}`).getByTestId("drag-handle").boundingBox();
  const target = await page.getByTestId(`roster-row-${String(to)}`).boundingBox();
  if (!grip || !target) throw new Error("roster rows are not on screen");
  const x = grip.x + grip.width / 2;
  await page.mouse.move(x, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, grip.y + grip.height / 2 + 8, { steps: 2 });
  await page.mouse.move(x, target.y + target.height / 2 + 12, { steps: 14 });
  await page.waitForTimeout(250);
  await page.screenshot({ path: test.info().outputPath("dragging.png") });
  await page.mouse.up();
}

for (const device of [
  { label: "desktop", viewport: { width: 1440, height: 900 }, to: 4 },
  { label: "phone", viewport: { width: 390, height: 844 }, to: 3 },
]) {
  test.describe(`roster reorder on a ${device.label}`, () => {
    test.use({ viewport: device.viewport });

    test("dragging the grip slides the players between the two slots", async ({ page }) => {
      await openTeam(page);
      if (device.label === "phone") {
        await expect(page.getByTestId("roster-cards")).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);
      }
      const before = await names(page, device.to);
      await dragGrip(page, 1, device.to);
      await expect(nameAt(page, device.to)).toHaveText(before[0] ?? "");
      expect(await names(page, device.to)).toEqual([...before.slice(1), before[0]]);
      await page.screenshot({ path: test.info().outputPath("after.png"), fullPage: true });
    });

    test("firing from the row menu asks first and can be undone", async ({ page }) => {
      await openTeam(page);
      const name = (await nameAt(page, 2).textContent()) ?? "";
      await page.getByTestId("roster-row-2").getByTestId("player-menu").click();
      await page.getByTestId("fire-player").click();
      await page.screenshot({ path: test.info().outputPath("confirm.png") });
      await page.getByTestId("confirm-fire").click();
      await expect(page.getByTestId("roster-row-2")).toContainText("Empty slot");
      await expect(page.getByTestId("fire-undo")).toContainText(`Fired ${name}`);
      await page.screenshot({ path: test.info().outputPath("undo.png") });
      await page.getByTestId("fire-undo").getByRole("button", { name: "Undo" }).click();
      await expect(nameAt(page, 2)).toHaveText(name);
    });
  });
}
