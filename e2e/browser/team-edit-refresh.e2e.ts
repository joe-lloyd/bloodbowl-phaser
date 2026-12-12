import { fixtureValue } from "../../src/testing/fixtureValue";
import { test, expect, type Page } from "@playwright/test";

const STORAGE_KEY = "bloodbowl_teams";

async function storedTeams(page: Page) {
  return page.evaluate(
    (key) =>
      (
        JSON.parse(localStorage.getItem(key) ?? "[]") as {
          id: string;
          name: string;
        }[]
      ).map(({ id, name }) => ({ id, name })),
    STORAGE_KEY
  );
}

test("Edit a team: the edit page survives a refresh and a direct link", async ({
  page,
}) => {
  page.on("dialog", (dialog) => void dialog.accept());
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/build-team/new-team");
  await page.getByTestId("roster-choice-Dwarf").click();
  await page.getByRole("tab", { name: "Details", exact: true }).click();
  await page.getByTestId("team-name").fill("Refresh Dwarfs");
  await page.getByRole("button", { name: /Save draft/ }).click();
  await expect(page).toHaveURL(/\/build-team$/);
  const [saved] = await storedTeams(page);
  expect(fixtureValue(saved).name).toBe("Refresh Dwarfs");

  await page.getByTestId("team-card").getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/build-team/${fixtureValue(saved).id}$`));
  await page.reload();
  await page.getByRole("tab", { name: "Details", exact: true }).click();
  const roster = page.getByRole("combobox", { name: "Roster", exact: true });
  await expect(page.getByTestId("team-name")).toHaveValue(
    "Refresh Dwarfs"
  );
  await expect(roster).toHaveValue("Dwarf");
  await expect(
    page.getByRole("tablist", { name: "Roster categories" })
  ).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("after-refresh.png") });

  await page.getByTestId("team-name").fill("Refresh Dwarfs II");
  await page.getByRole("button", { name: /Save draft/ }).click();
  await expect(page).toHaveURL(/\/build-team$/);
  expect(await storedTeams(page)).toEqual([
    { id: fixtureValue(saved).id, name: "Refresh Dwarfs II" },
  ]);

  const direct = await page.context().newPage();
  await direct.goto(`/build-team/${fixtureValue(saved).id}`);
  await direct.getByRole("tab", { name: "Details", exact: true }).click();
  await expect(direct.getByTestId("team-name")).toHaveValue(
    "Refresh Dwarfs II"
  );
  await expect(
    direct.getByRole("combobox", { name: "Roster", exact: true })
  ).toHaveValue("Dwarf");
  await direct.screenshot({ path: test.info().outputPath("direct-link.png") });
  await direct.close();
});
