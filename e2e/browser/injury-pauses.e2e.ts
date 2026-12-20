import { test, expect } from "@playwright/test";
import { GameApp } from "../support/pages/game";
import { PITCH_SCENE } from "../support/pitchScene";

test.use({ contextOptions: { reducedMotion: "no-preference" } });

test("Pause lab waits for the block choice, plays the impacts and holds the pitch through the casualty count", async ({ page }) => {
  const app = new GameApp(page);
  await page.goto("/sand-box?pauseLab=200");
  await app.pitch.waitForCanvas();
  await page.evaluate(`(() => {
    window.__injurySteps = [];
    window.eventBus.on("ui:pitchCue", cue => window.__injurySteps.push(cue));
  })()`);
  await page.getByRole("button", { name: "Start block" }).click();
  await app.hud.rollBlockDice();
  const heldForChoice = await page.evaluate<boolean>(`new Promise(resolve => {
    const scene = ${PITCH_SCENE};
    const resumed = () => resolve(false);
    scene.events.once("resume", resumed);
    setTimeout(() => {
      scene.events.off("resume", resumed);
      resolve(scene.sys.isPaused());
    }, 1000);
  })`);
  expect(heldForChoice).toBe(true);
  await page.evaluate(`(() => {
    (${PITCH_SCENE}).events.once("resume", () => window.__injurySteps.push("play resumed"));
  })()`);
  await app.hud.chooseBlockResult("pow");
  await expect(page.getByRole("heading", { name: "Choose a push square" })).toBeVisible();
  await expect(page.getByLabel("Pitch speed")).toHaveText("0.00×");
  expect(await page.evaluate("window.__injurySteps")).toEqual([]);
  expect(await app.bridge.pitchHighlights()).toContainEqual({ x: 9, y: 7 });
  await app.pitch.clickSquare({ x: 9, y: 7 });
  await expect(page.getByLabel("Pitch speed")).toHaveText("1.00×");
  await page.evaluate(`(() => {
    const scene = ${PITCH_SCENE};
    const log = window.__injurySteps;
    let counting = false;
    scene.events.on("prerender", () => {
      if (counting && log.at(-1) !== "pitch changed") log.push("pitch changed");
    });
    window.eventBus.on("ui:diceThrow", ({ stage, rollType }) => {
      if (stage === "thrown") {
        counting = true;
        log.push(rollType.split(" (")[0], scene.sys.isPaused());
      }
      if (stage === "done" && rollType.startsWith("Casualty Roll")) {
        counting = false;
        log.push("count finished");
      }
    });
    window.eventBus.on("playerCasualtyInflicted", () => log.push("casualty applied"));
    scene.events.on("resume", () => log.push("play resumed"));
  })()`);
  await app.hud.answerFollowUp(true);
  await expect.poll(() => page.evaluate("window.__injurySteps"), { timeout: 30_000 }).toEqual([
    "play resumed", "contact", "land",
    "Armour Roll", true, "Injury Roll", true, "Casualty Roll", true,
    "count finished", "casualty applied", "play resumed",
  ]);
});

test("Reset a paused play and roll again on the same pitch", async ({ page }) => {
  const app = new GameApp(page);
  await page.goto("/sand-box?pauseLab=400");
  const start = page.getByRole("button", { name: "Start block" });
  await start.click();
  await app.hud.rollBlockDice();
  await app.hud.chooseBlockResult("pow");
  await expect(page.getByTestId("push-choice-prompt")).toBeVisible();
  const pitch = await app.pitch.canvas.elementHandle();
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(start).toBeEnabled();
  await expect(page.getByTestId("push-choice-prompt")).toBeHidden();
  await expect(page.getByRole("button", { name: "400", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await pitch.evaluate((canvas) => canvas.isConnected)).toBe(true);
  await start.click();
  await app.hud.rollBlockDice();
  await app.hud.chooseBlockResult("pow");
  await expect(page.getByLabel("Pitch speed")).toHaveText("0.00×");
});
