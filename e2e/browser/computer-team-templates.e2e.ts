import { confirmPregame } from "../support/pregame";
import { expect, type Page, test } from "@playwright/test";
import { GameApp } from "../support/pages/game";
import { seedAllRosters } from "../support/seedTeams";
import { pickTeam } from "../support/teamSelect";

async function openCatalogue(page: Page, query = "") {
  await page.goto("/build-team");
  await page.getByRole("link", { name: "Computer teams", exact: true }).click();
  if (query)
    await page
      .getByRole("textbox", { name: "Find a computer team" })
      .fill(query);
}

const savedTeams = (page: Page) =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("bloodbowl_teams") ?? "[]") as {
        id: string;
        name: string;
        computerCoached?: boolean;
        computerTemplateId?: string;
        activeCompetitionId?: string;
        advancementMode?: string;
        players: { id: string }[];
      }[]
  );
test("Play the computer: a saved team plays a catalogue opponent without saving it", async ({
  page,
}) => {
  page.on("dialog", (dialog) => void dialog.accept());
  await seedAllRosters(page, { fullStrength: true });
  const teamsBefore = await savedTeams(page);
  const saved = teamsBefore.length;
  await openCatalogue(page, "Green Bay Smackers");
  await page.getByRole("button", { name: "Play against", exact: true }).click();
  await expect(
    page.getByRole("radio", { name: /Versus computer/ })
  ).toHaveAttribute("aria-checked", "true");
  await expect(
    page.getByRole("button", { name: /^Computer: Green Bay Smackers/ })
  ).toBeVisible();
  await pickTeam(page, "Home", /Human Founders/);
  await page.getByRole("button", { name: /Start Game/ }).click();
  const app = new GameApp(page);
  await app.bridge.waitForReady();
  await app.rollWeather();
  await confirmPregame(page);
  await expect(page.getByRole("button", { name: "FLIP COIN" })).toBeVisible({
    timeout: 15_000,
  });
  const snapshot = await app.bridge.snapshot();
  const opponent = snapshot.teams.find(
    (team) => team.name === "Green Bay Smackers"
  );
  expect(opponent?.players).toHaveLength(7);
  expect(opponent?.players.map((player) => player.positionName)).toEqual([
    "Big Un Blocker",
    "Big Un Blocker",
    "Orc Blitzer",
    "Orc Blitzer",
    "Orc Lineman",
    "Orc Lineman",
    "Goblin Lineman",
  ]);
  expect(await savedTeams(page)).toHaveLength(saved);
});
