import { test, expect, type Page } from "@playwright/test";
import { cameraState } from "../support/camera";
import { kickTheBall } from "../support/kickoff";
import { Pad } from "../support/pad";
import { PITCH_SCENE } from "../support/pitchScene";
import { GameApp } from "../support/pages/game";
import { clearPitch, startSetup, UNDERWORLD } from "../support/setup";
import { fixtureValue } from "../../src/testing/fixtureValue";

const drawnSquares = (page: Page) =>
  page.evaluate<string[]>(`(() => {
    const scene = ${PITCH_SCENE};
    return [...scene.playerSprites.values()]
      .filter((sprite) => sprite.visible)
      .map((sprite) => scene.pitch.worldToGrid(sprite.x, sprite.y))
      .map(({ x, y }) => x + "," + y);
  })()`);

const markedSquare = (page: Page) =>
  page.evaluate<{ x: number; y: number }>(`(() => {
    const scene = ${PITCH_SCENE};
    const { x, y } = scene.children.list.find(({ name }) => name === "pad_marker");
    return scene.pitch.worldToGrid(x, y);
  })()`);

async function shot(page: Page, name: string): Promise<void> {
  await test.info().attach(name, { body: await page.screenshot(), contentType: "image/png" });
}

const rollBlock = (page: Page, pad: Pad) =>
  pad.pressWhile("a", page.getByTestId("block-roll-dice").and(page.locator("[data-pad-focus]")));

test("Play with a controller: pick the second of two block dice", async ({ page }) => {
  const pad = await Pad.plugIn(page);
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "block-injury-stun", seed: 10 });
  await pad.wake();
  await pad.press("a");
  await pad.press("a");
  await pad.bumpTo("action-block");
  await pad.press("a");
  await pad.press("up", "left");
  await pad.press("a");
  await rollBlock(page, pad);

  const second = page.getByTestId("block-die-1");
  await pad.bumpTo("block-die-1");
  await shot(page, "two-dice");
  const chosen = await second.textContent();
  await pad.pressWhile("a", second);
  await expect(page.getByTestId("dice-log")).toContainText(`Selected · ${String(chosen)}`);
});

test("Play with a controller: pick a player, choose Block with the bumpers, push and stay put", async ({ page }) => {
  const pad = await Pad.plugIn(page);
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "basic-scrimmage", seed: 1 });
  await app.pitch.waitForCameraToSettle();
  const before = await cameraState(page);

  await pad.wake();
  await pad.press("rb");
  await app.pitch.waitForCameraToSettle();
  const close = await cameraState(page);
  expect(close.zoom).toBeGreaterThan(before.zoom * 1.3);
  await shot(page, "closed-in");

  await pad.press("a");
  await expect(app.hud.actionMenu()).toBeVisible();
  await pad.bumpTo("action-block");
  await shot(page, "action-menu");
  await pad.press("a");

  await pad.press("down", "right");
  await pad.press("a");
  await expect(app.hud.blockDiceDialog()).toBeVisible();
  await expect(page.getByTestId("block-roll-dice")).toHaveAttribute("data-pad-focus", "");
  await shot(page, "block-dialog");
  await rollBlock(page, pad);
  await expect(page.getByTestId("push-choice-prompt")).toBeVisible();
  await pad.press("down", "right");
  await shot(page, "push-choice");
  await pad.press("a");

  await expect(app.hud.followUpDialog()).toBeVisible();
  await shot(page, "follow-up");
  await pad.pressWhile("b", app.hud.followUpDialog());
  await expect.poll(() => app.pitch.squareOf("team2:0")).toEqual({ x: 11, y: 5 });
  await expect.poll(() => app.pitch.squareOf("team1:0")).toEqual({ x: 9, y: 5 });
});

test.describe("with animations on", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("Play with a controller: the marker moves while the pitch waits for a push", async ({ page }) => {
    const pad = await Pad.plugIn(page);
    const app = new GameApp(page);
    await app.sandbox.open({ scenario: "basic-scrimmage", seed: 1 });
    await pad.wake();
    await pad.press("rb");
    await pad.press("a");
    await pad.bumpTo("action-block");
    await pad.press("a");
    await pad.press("down", "right");
    await pad.press("a");
    await rollBlock(page, pad);
    await expect(page.getByTestId("push-choice-prompt")).toBeVisible();
    await expect.poll(() => page.evaluate(`(${PITCH_SCENE}).sys.isPaused()`)).toBe(true);
    await expect.poll(() => markedSquare(page)).toEqual({ x: 10, y: 5 });
    await shot(page, "before-the-step");
    await pad.press("down", "right");
    await expect.poll(() => markedSquare(page)).toEqual({ x: 11, y: 5 });
    await shot(page, "after-the-step");
    await pad.press("a");
    await expect(app.hud.followUpDialog()).toBeVisible();
  });
});

test("Play with a controller: read the kick-off table, then roll", async ({ page }) => {
  const pad = await Pad.plugIn(page);
  const app = new GameApp(page);
  await kickTheBall(app, "charge");
  const roll = page.getByRole("button", { name: "ROLL KICK-OFF" });
  await expect(roll).toBeVisible({ timeout: 30_000 });
  await pad.wake();
  await expect(roll).toHaveAttribute("data-pad-focus", "");
  await pad.bumpTo(page.getByTestId("kickoff-table").locator("[tabindex='0']").filter({ hasText: "Charge" }));
  await expect(page.getByTestId("kickoff-table-detail")).toContainText("Charge");
  await shot(page, "kickoff-table");
  await pad.bumpTo(roll);
  await pad.pressWhile("a", roll);
  await expect(page.getByTestId("kickoff-table-dialog")).toBeHidden({ timeout: 20_000 });
});

test("Play with a controller: look at both sidelines, zoom, open the menu and end the turn", async ({ page }) => {
  const pad = await Pad.plugIn(page);
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "basic-scrimmage", seed: 1 });
  const [home, away] = await app.bridge.teams();
  await pad.wake();
  await pad.press("a");

  await pad.press("y");
  await app.pitch.waitForCameraToSettle();
  await expect(page.getByText(fixtureValue(home.players[3]).name, { exact: true }).first()).toBeVisible();
  await shot(page, "home-bench");
  await pad.press("y");
  await app.pitch.waitForCameraToSettle();
  await expect(page.getByText(fixtureValue(away.players[3]).name, { exact: true }).first()).toBeVisible();
  await shot(page, "away-bench");
  await pad.press("y");

  const near = await cameraState(page);
  await pad.holdUntil("rt", () =>
    expect
      .poll(async () => {
        const nearer = await cameraState(page);
        return nearer.zoom;
      })
      .toBeGreaterThan(near.zoom * 1.1)
  );
  await pad.press("r3");
  await app.pitch.waitForCameraToSettle();
  const whole = await cameraState(page);
  expect(whole.zoom).toBeLessThan(near.zoom);

  await pad.press("menu");
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page.locator("[role=menu] [data-pad-focus]")).toHaveCount(1);
  await shot(page, "match-menu");
  await pad.pressWhile("b", page.getByRole("menu"));

  const { activeTeamId } = await app.bridge.phase();
  await pad.press("x");
  expect(await app.bridge.phase()).toMatchObject({ activeTeamId });
  await pad.holdUntil("x", () =>
    expect
      .poll(async () => {
        const phase = await app.bridge.phase();
        return phase.activeTeamId;
      })
      .not.toBe(activeTeamId)
  );
});

test("Set up with a controller: carry a player from the bench to the pitch, and put one back", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const pad = await Pad.plugIn(page);
  const app = new GameApp(page);
  await startSetup(page, app);
  await clearPitch(page);
  const placed = async () => {
    const { teams } = await app.bridge.snapshot();
    const team = fixtureValue(teams.find(({ name }) => name === UNDERWORLD));
    return team.players.flatMap(({ position }) => position ?? []);
  };

  const theirBench = () =>
    page.evaluate<string>(`(() => {
      const [, theirs] = (${PITCH_SCENE}).dugouts.values();
      return theirs.occupants().map(({ sprite }) => sprite.x + "," + sprite.y).join(" ");
    })()`);

  await pad.wake();
  await pad.press("a");
  await pad.press("y");
  const seated = await theirBench();
  await pad.press("a");
  await pad.press("right");
  expect(await theirBench()).toBe(seated);
  await pad.press("y");
  await pad.press("y");
  await app.pitch.waitForCameraToSettle();
  await shot(page, "bench");
  await pad.press("a");
  await pad.press("y");
  await shot(page, "carrying");
  await pad.press("a");
  await expect(page.getByTestId("setup-checklist")).toContainText("Players placed 1/7");
  const [first] = await placed();

  await pad.press("a");
  await pad.press("left");
  await pad.press("b");
  expect(await placed()).toEqual([first]);

  await pad.press("right");
  await pad.press("a");
  await pad.press("y");
  await pad.press("a");
  await expect(page.getByTestId("setup-checklist")).toContainText("Players placed 0/7");

  await pad.press("a");
  await pad.press("y");
  await pad.press("a");
  await expect(page.getByTestId("setup-checklist")).toContainText("Players placed 1/7");
  await pad.press("a");
  await pad.bumpTo("formation-menu");
  await pad.press("a");
  await pad.pressWhile("a", page.getByTestId("formation-grid"));
  await expect(page.getByTestId("setup-checklist")).toContainText("Players placed 7/7");
  await page.mouse.move(640, 300);
  await page.mouse.move(660, 320);
  await expect(page.locator("html")).not.toHaveAttribute("data-input", "pad");
  const lineup = await placed();
  expect(new Set(await drawnSquares(page))).toEqual(
    new Set(lineup.map(({ x, y }) => `${String(x)},${String(y)}`))
  );
});
