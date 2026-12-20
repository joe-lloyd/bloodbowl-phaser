import { test, expect } from "@playwright/test";
import { GameApp } from "../support/pages/game";
import { PITCH_SCENE } from "../support/pitchScene";

test("Pause lab holds one pitch frame through the last casualty count before removing the player", async ({ page }) => {
  const app = new GameApp(page);
  await page.goto("/sand-box?pauseLab=200");
  await app.pitch.waitForCanvas();
  await page.getByRole("button", { name: "Start block" }).click();
  await app.hud.rollBlockDice();
  await app.hud.chooseBlockResult("pow");
  await expect(page.getByRole("heading", { name: "Choose a push square" })).toBeVisible();
  await app.pitch.clickSquare({ x: 9, y: 7 });
  await page.evaluate(`(() => {
    const scene = ${PITCH_SCENE};
    const log = window.__injurySteps = [];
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
    "Armour Roll", true, "Injury Roll", true, "Casualty Roll", true,
    "count finished", "casualty applied", "play resumed",
  ]);
});
