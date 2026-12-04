import { test, expect, type Page } from "@playwright/test";
import { GameApp } from "../support/pages/game";
import { seedAllRosters } from "../support/seedTeams";
import { pickTeam } from "../support/teamSelect";
import { confirmPregame } from "../support/pregame";

const PHONE = { width: 844, height: 390 };
const SQUARE_PX = 70 * Math.SQRT1_2;

test.use({
  hasTouch: true,
  isMobile: true,
  contextOptions: { reducedMotion: "no-preference" },
});

interface Shot {
  squarePx: number;
  centreX: number;
  dugoutShown: number;
}

async function look(app: GameApp, page: Page, teamId: string): Promise<Shot> {
  const camera = await page.evaluate(() =>
    globalThis.__bbTestBridge.cameraState()
  );
  const size = await app.pitch.canvasSize();
  const points = await page.evaluate(
    (id) => globalThis.__bbTestBridge.dugoutToCanvas(id),
    teamId
  );
  const shown = points.filter(
    (p) => p.x >= 0 && p.x <= size.width && p.y >= 0 && p.y <= size.height
  );
  return {
    squarePx: (camera?.zoom ?? 0) * SQUARE_PX,
    centreX: camera?.centre.x ?? 0,
    dugoutShown: shown.length / Math.max(1, points.length),
  };
}

async function expectPlayersClear(page: Page, app: GameApp, teamId?: string) {
  const snapshot = await app.bridge.snapshot();
  const squares = snapshot.teams
    .filter((team) => !teamId || team.id === teamId)
    .flatMap((team) => team.players.flatMap((p) => (p.position ? [p.position] : [])));
  expect(squares.length).toBeGreaterThan(0);
  for (const square of squares) {
    const spot = await app.pitch.viewportPoint(square);
    const hit = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.tagName ?? "nothing",
      spot
    );
    expect(hit, `square ${String(square.x)},${String(square.y)}`).toBe("CANVAS");
  }
}

test("on a phone the opening shows each team up close, then each setup, then the kick-off", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const app = new GameApp(page);
  page.on("dialog", (dialog) => void dialog.accept());
  await seedAllRosters(page, { fullStrength: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/select-team");
  await pickTeam(page, "Home", /Human Founders/);
  await pickTeam(page, "Away", /Orc Founders/);
  await page.getByRole("button", { name: /Start Game/ }).click();
  await page.setViewportSize(PHONE);
  await app.bridge.waitForReady();
  const [homeTeam, awayTeam] = await app.bridge.teams();

  const banner = page.getByTestId("announcement");
  const intros: Shot[] = [];
  for (const team of [homeTeam, awayTeam]) {
    await expect(banner).toContainText(team.name, { timeout: 15_000 });
    await app.pitch.waitForCameraToSettle();
    const shot = await look(app, page, team.id);
    expect(shot.squarePx).toBeGreaterThanOrEqual(20);
    expect(shot.dugoutShown).toBeGreaterThan(0.8);
    intros.push(shot);
  }
  const [home, away] = intros;
  expect(Math.abs((home?.centreX ?? 0) - (away?.centreX ?? 0))).toBeGreaterThan(100);

  await page.getByRole("button", { name: "ROLL WEATHER" }).tap({ timeout: 15_000 });
  await page.getByRole("button", { name: "ON TO THE COIN TOSS" }).tap({ timeout: 15_000 });
  await confirmPregame(page);
  await page.getByRole("button", { name: "FLIP COIN" }).tap();
  await expect(page.getByText(/wins the toss!$/)).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: /^(RECEIVE|KICK)$/ }).first().tap();

  for (const side of ["Setup Defense", "Setup Offense"]) {
    await expect(page.getByText(side)).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "LOAD" }).tap();
    const confirm = page.getByRole("button", { name: /CONFIRM SETUP/ });
    await expect(confirm).toBeVisible({ timeout: 15_000 });
    await app.pitch.waitForCameraToSettle();
    const state = await app.bridge.snapshot();
    const setting = state.activeTeamId ?? "";
    const shot = await look(app, page, setting);
    expect(shot.squarePx).toBeGreaterThanOrEqual(20);
    await expectPlayersClear(page, app, setting);
    await confirm.tap();
  }

  await expect(page.getByTestId("move-hint")).toHaveText(
    "Tap your kicker, then a square in their half",
    { timeout: 15_000 }
  );
  await page.waitForTimeout(400);
  await app.pitch.waitForCameraToSettle();
  const kickoff = await look(app, page, homeTeam.id);
  expect(kickoff.squarePx).toBeGreaterThanOrEqual(20);
  await expectPlayersClear(page, app);
});
