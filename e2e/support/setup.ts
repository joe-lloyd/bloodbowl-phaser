import { expect, type Page } from "@playwright/test";
import { GamePhase } from "../../src/types/GameState";
import { fixtureValue } from "../../src/testing/fixtureValue";
import type { GameApp } from "./pages/game";
import { confirmPregame } from "./pregame";
import { seedAllRosters } from "./seedTeams";
import { pickTeam } from "./teamSelect";

export const UNDERWORLD = "Underworld Denizens Founders";
const OPPONENT = "Human Founders";

export async function pickFormation(page: Page, name: RegExp): Promise<void> {
  await page.getByTestId("formation-menu").click();
  const grid = page.getByTestId("formation-grid");
  await expect(grid.getByTestId("formation-thumb").first()).toBeVisible();
  await grid.getByRole("option", { name }).click();
  await expect(grid).toHaveCount(0);
}

export async function placedAt(app: GameApp, teamId: string, playerId: string) {
  const snapshot = await app.bridge.snapshot();
  const players = fixtureValue(snapshot.teams.find((t) => t.id === teamId)).players;
  return fixtureValue(players.find((p) => p.id === playerId)).position;
}

export async function startSetup(page: Page, app: GameApp): Promise<void> {
  page.on("dialog", (dialog) => void dialog.accept());

  await seedAllRosters(page, { fullStrength: true });
  await page.goto("/select-team");
  await pickTeam(page, "Home", new RegExp(UNDERWORLD));
  await pickTeam(page, "Away", new RegExp(OPPONENT));
  await page.getByRole("button", { name: /Start Game/ }).click();
  await app.bridge.waitForReady();

  await app.rollWeather(45_000);
  await confirmPregame(page);
  const flip = page.getByRole("button", { name: "FLIP COIN" });
  await expect(flip).toBeVisible({ timeout: 15_000 });
  await flip.click();
  const toss = page.getByText(/wins the toss!$/);
  await expect(toss).toBeVisible({ timeout: 10_000 });
  const teams = await app.bridge.teams();
  const homeTeam = fixtureValue(teams.find((t) => t.name === UNDERWORLD));
  const tossText = await toss.textContent();
  const homeWon = tossText?.startsWith(UNDERWORLD) === true;

  await page.getByRole("button", { name: homeWon ? "KICK" : "RECEIVE" }).click();

  await expect
    .poll(
      async () => {
        const current = await app.bridge.phase();
        return current.phase;
      },
      { timeout: 15_000 }
    )
    .toBe(GamePhase.SETUP);
  await expect
    .poll(
      async () => {
        const current = await app.bridge.phase();
        return current.activeTeamId;
      },
      { timeout: 15_000 }
    )
    .toBe(homeTeam.id);
  await expect(page.getByTestId("setup-checklist")).toBeVisible({
    timeout: 15_000,
  });
  await app.pitch.waitForCameraToSettle();
}

export async function clearPitch(page: Page): Promise<void> {
  await page.getByRole("button", { name: /CLEAR/ }).first().click();
  await expect(page.getByTestId("setup-checklist")).toContainText(
    "Players placed 0/7"
  );
}
