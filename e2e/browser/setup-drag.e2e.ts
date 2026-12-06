import { fixtureValue } from "../../src/testing/fixtureValue";
import { confirmPregame } from "../support/pregame";

import { test, expect, type Page } from "@playwright/test";
import { GameApp } from "../support/pages/game";
import { nextFrame } from "../support/frame";
import { seedAllRosters } from "../support/seedTeams";
import { GamePhase } from "../../src/types/GameState";
import { pickTeam } from "../support/teamSelect";

interface Square {
  x: number;
  y: number;
}

const UNDERWORLD = "Underworld Denizens Founders";
const OPPONENT = "Human Founders";
const TROLL = 3;
const DUGOUT_TROLL = { x: 9, y: -2 };
const DROP = { x: 1, y: 5 };

test("Set up a team: a coach drags a player from the dugout onto the pitch", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const app = new GameApp(page);
  await startSetup(page, app, UNDERWORLD);
  const teamList = await app.bridge.teams();
  const team = fixtureValue(teamList.find((t) => t.name === UNDERWORLD));
  const troll = fixtureValue(team.players[TROLL]).id;

  await clearPitch(page);
  await dragSquare(page, app, { from: DUGOUT_TROLL, to: DROP });

  await expect.poll(() => positionOf(app, team.id, troll)).toEqual(DROP);
  await expect(page.getByTestId("setup-checklist")).toContainText("Players placed 1/7");
});

async function positionOf(app: GameApp, teamId: string, playerId: string) {
  const snapshot = await app.bridge.snapshot();
  const players = fixtureValue(snapshot.teams.find((t) => t.id === teamId)).players;
  return fixtureValue(players.find((p) => p.id === playerId)).position;
}

async function dragSquare(page: Page, app: GameApp, { from, to }: { from: Square; to: Square }) {
  const start = await app.pitch.viewportPoint(from);
  const end = await app.pitch.viewportPoint(to);
  await page.mouse.move(start.x, start.y);
  await nextFrame(page);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await nextFrame(page);
  await page.mouse.up();
}

async function startSetup(
  page: Page,
  app: GameApp,
  home: string
): Promise<void> {
  page.on("dialog", (dialog) => void dialog.accept());

  await seedAllRosters(page, { fullStrength: true });
  await page.goto("/select-team");
  await pickTeam(page, "Home", new RegExp(home));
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
  const homeTeam = fixtureValue(teams.find((t) => t.name === home));
  const tossText = await toss.textContent();
  const homeWon = tossText?.startsWith(home) === true;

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

async function clearPitch(page: Page): Promise<void> {
  await page.getByRole("button", { name: /CLEAR/ }).first().click();
  await expect(page.getByTestId("setup-checklist")).toContainText(
    "Players placed 0/7"
  );
}
