import { test, expect, type Page } from "../support/padTest";
import { mkdirSync } from "node:fs";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";
import { getRosterByRosterName } from "../../src/data/RosterTemplates";
import { foundClub } from "../../src/game/rules/club";
import { hirePlayer } from "../../src/game/rules/teamPricing";
import { chooseFirstLinemanAsVeteran } from "../../src/game/rules/veteran";
import { RosterName } from "../../src/types/Team";

const out = { dir: "" };
const shot = (page: Page, name: string) => page.screenshot({ path: `${out.dir}/${name}.png`, fullPage: true });

function clubLibrary(): { teams: string; clubId: string } {
  const club = foundClub("Altdorf Anvils", RosterName.HUMAN);
  const lineman = getRosterByRosterName(RosterName.HUMAN).playerTemplates.find(
    (template) => template.positionName === "Human Lineman"
  );
  if (!lineman) throw new Error("no Human Lineman");
  for (let index = 0; index < 7; index++) hirePlayer(club, lineman);
  chooseFirstLinemanAsVeteran(club);
  return { teams: JSON.stringify([dehydrateTeam(club)]), clubId: club.id };
}

const playOut = (page: Page, { type, id, clubId }: { type: "league" | "tournament"; id: string; clubId: string }) =>
  page.evaluate(
    async ([kind, competitionId, club]) => {
      const seed = await import("../../e2e/fullgame/clubSeed.ts");
      return seed.playOut(kind, competitionId, club);
    },
    [type, id, clubId] as const
  );

const seasonIds = (page: Page, clubId: string) =>
  page.evaluate(async (club) => {
    const seed = await import("../../e2e/fullgame/clubSeed.ts");
    return seed.seasonIds(club);
  }, clubId);

test("a club plays a season, its play-offs and redraft, then picks squads", async ({ page }) => {
  out.dir = test.info().outputPath("club-season");
  mkdirSync(out.dir, { recursive: true });
  const { teams, clubId } = clubLibrary();
  await page.goto("/");
  await page.evaluate((library) => {
    localStorage.clear();
    localStorage.setItem("bloodbowl_teams", library);
  }, teams);

  await page.goto(`/clubs/${clubId}/season`);
  await page.getByRole("button", { name: "Start season 1" }).click();
  await expect(page.getByText("Season under way")).toBeVisible();
  await shot(page, "1-season-under-way");

  const { leagueId } = await seasonIds(page, clubId);
  expect(leagueId).toBeDefined();
  expect(await playOut(page, { type: "league", id: String(leagueId), clubId })).toBe(28);
  await page.reload();
  await expect(page.getByText("The regular season is over")).toBeVisible();
  await shot(page, "2-regular-season-over");

  await page.getByRole("button", { name: "Start the play-offs" }).click();
  await expect(page.getByText("Play-offs under way")).toBeVisible();
  await page.getByRole("button", { name: "Open the play-offs" }).click();
  await expect(page.getByText(/third/i).first()).toBeVisible();
  await shot(page, "3-play-off-bracket");

  const { playOffsId } = await seasonIds(page, clubId);
  expect(await playOut(page, { type: "tournament", id: String(playOffsId), clubId })).toBe(4);
  await page.goto(`/clubs/${clubId}/season`);
  await expect(page.getByText("The play-offs are over")).toBeVisible();
  await page.getByRole("button", { name: "Finish season" }).click();
  await expect(page.getByRole("heading", { name: "Redraft Altdorf Anvils" })).toBeVisible();
  await shot(page, "4-redraft");

  await page.getByRole("button", { name: "Confirm the redraft" }).click();
  await expect(page.getByRole("button", { name: "Start season 2" })).toBeVisible();
  await shot(page, "5-season-2-ready");
  await page.getByRole("button", { name: "Start season 2" }).click();
  await expect(page.getByText("Season under way")).toBeVisible();
  const second = await seasonIds(page, clubId);
  expect(second.leagueId).toBeDefined();
  expect(second.leagueId).not.toBe(leagueId);

  await page.goto(`/clubs/${clubId}`);
  await page.getByLabel("Go to section").selectOption("Squads");
  await expect(page.getByRole("checkbox").first()).toBeVisible();
  await shot(page, "6-squads");
});
