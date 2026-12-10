import { test, expect, type Page } from "@playwright/test";
import { GameApp } from "../support/pages/game";
import type { Square } from "../support/pages/pitch";

const SIZES = [
  { size: "desktop", touch: false, use: { viewport: { width: 1440, height: 900 } } },
  {
    size: "phone",
    touch: true,
    use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  },
] as const;

function presser({ page, app, touch }: { page: Page; app: GameApp; touch: boolean }) {
  return async (square: Square): Promise<void> => {
    if (!touch) {
      await app.pitch.clickSquare(square);
      return;
    }
    await app.pitch.waitForCameraToSettle();
    const at = await app.pitch.viewportPoint(square);
    await page.touchscreen.tap(at.x, at.y);
  };
}


async function skillEffects(app: GameApp): Promise<string[]> {
  const events = await app.bridge.events();
  return events.flatMap(({ name, data }) =>
    name === "skillTriggered" && typeof data === "object" && data !== null && "effect" in data && typeof data.effect === "string"
      ? [data.effect]
      : []
  );
}

async function effectsStartingWith(app: GameApp, prefix: string): Promise<string[]> {
  const effects = await skillEffects(app);
  return effects.filter((effect) => effect.startsWith(prefix));
}

async function ballSquare(app: GameApp): Promise<Square | null> {
  const snapshot = await app.bridge.snapshot();
  return snapshot.ballPosition;
}

async function open(page: Page, touch: boolean, scenario: { scenario: string; seed: number; outcome?: string }) {
  const app = new GameApp(page);
  await app.sandbox.open(scenario);
  await app.pitch.waitForCameraToSettle();
  const openPlan = async (): Promise<void> => {
    if (touch) await page.getByTestId("action-plan-toggle").click();
  };
  return { app, press: presser({ page, app, touch }), openPlan };
}

for (const { size, touch, use } of SIZES) {
  test.describe(size, () => {
    test.use(use);
    const shot = (page: Page, name: string) =>
      page.screenshot({ path: test.info().outputPath(`${size}-${name}.png`) });

    test("Play a turn: kick a team-mate with a player who can also throw", async ({ page }) => {
      const { app, press, openPlan } = await open(page, touch, { scenario: "kick-or-throw-team-mate", seed: 1 });
      await press(await app.pitch.squareOf("team1:0"));
      await expect(app.hud.actionButton("throwTeamMate")).toBeVisible();
      await expect(app.hud.actionButton("throwTeamMate-kick")).toBeVisible();
      await shot(page, "kick-menu");

      await app.hud.actionButton("throwTeamMate-kick").click();
      await app.hud.rollNegatraitIfAsked("team1:0");
      await expect(page.getByTestId("action-step-throw")).toContainText("Kick Team-mate");
      await press(await app.pitch.squareOf("team1:3"));
      await expect(page.getByTestId("action-step-throw")).toHaveAttribute("data-active", "true");
      await press({ x: 12, y: 5 });
      await expect(page.getByTestId("action-plan")).toContainText("Kick Team-mate");
      await openPlan();
      await expect(page.getByTestId("action-plan")).toContainText("Kick #");
      await shot(page, "kick-plan");

      await page.getByTestId("action-plan-go").click();
      await expect
        .poll(() => effectsStartingWith(app, "Kick Team-mate:"), { timeout: 20_000 })
        .toHaveLength(1);
      await shot(page, "kicked");
    });

    test("Play a turn: throw a Swoop team-mate and pick the way he swoops", async ({ page }) => {
      const { app, press, openPlan } = await open(page, touch, { scenario: "swoop-template", seed: 5, outcome: "swoop-applies" });
      await press(await app.pitch.squareOf("team1:0"));
      await app.hud.actionButton("throwTeamMate").click();
      await app.hud.rollNegatraitIfAsked("team1:0");
      await press(await app.pitch.squareOf("team1:3"));
      await expect(page.getByTestId("action-step-throw")).toHaveAttribute("data-active", "true");
      await press({ x: 14, y: 5 });
      await expect(page.getByTestId("plan-pick-plain")).toHaveAttribute("aria-checked", "true");
      await shot(page, "swoop-choices");

      await page.getByTestId("plan-pick-east").click();
      await expect(page.getByTestId("plan-pick-east")).toHaveAttribute("aria-checked", "true");
      await openPlan();
      await expect(page.getByTestId("action-plan")).toContainText("Swoops D6 squares ↘");
      await shot(page, "swoop-east");

      await page.getByTestId("action-plan-go").click();
      await expect
        .poll(() => skillEffects(app), { timeout: 20_000 })
        .toContain("Swoop: travels by the Throw-in Template facing east");
      await shot(page, "swooped");
    });

    test("Play a turn: throw a Hail Mary Pass inside the Range Ruler", async ({ page }) => {
      const { app, press, openPlan } = await open(page, touch, { scenario: "hail-mary-no-intercept", seed: 1, outcome: "no-interception" });
      await press(await app.pitch.squareOf("team1:0"));
      await app.hud.actionButton("pass").click();
      await press(await app.pitch.squareOf("team1:1"));
      await expect(page.getByTestId("plan-pick-plain")).toHaveAttribute("aria-checked", "true");
      await openPlan();
      await expect(page.getByTestId("action-plan")).toContainText("Short Pass");
      await expect(page.getByTestId("action-plan")).toContainText("Intercept #1");
      await shot(page, "pass-plan");

      await page.getByTestId("plan-pick-hailMary").click();
      await expect(page.getByTestId("action-plan")).toContainText("cannot be intercepted");
      await expect(page.getByTestId("action-plan")).not.toContainText("Intercept #1");
      await shot(page, "hail-mary-plan");

      await page.getByTestId("action-plan-go").click();
      await expect
        .poll(() => effectsStartingWith(app, "Hail Mary Pass"), { timeout: 20_000 })
        .toHaveLength(1);
      await shot(page, "hail-mary-thrown");
    });

    test("Play a turn: leave the ball behind with Fumblerooski", async ({ page }) => {
      const { app, press } = await open(page, touch, { scenario: "fumblerooski-leaves-ball", seed: 1, outcome: "ball-left-no-turnover" });
      await press(await app.pitch.squareOf("team1:0"));
      await press({ x: 5, y: 5 });
      await page.getByTestId("action-plan-go").click();
      await expect.poll(() => app.pitch.squareOf("team1:0"), { timeout: 20_000 }).toEqual({ x: 5, y: 5 });
      await expect(app.hud.actionButton("leave-ball")).toBeVisible();
      await shot(page, "leave-ball-menu");

      await app.hud.actionButton("leave-ball").click();
      await expect(page.getByTestId("action-step-fumblerooski")).toHaveAttribute("data-active", "true");
      await shot(page, "leave-ball-squares");

      await press({ x: 4, y: 5 });
      await expect.poll(() => ballSquare(app)).toEqual({ x: 4, y: 5 });
      await expect(page.getByTestId("action-step-fumblerooski")).toHaveCount(0);
      expect(await skillEffects(app)).toContain("Fumblerooski: left the ball behind without causing a Turnover");
      await shot(page, "ball-left");
    });
  });
}
