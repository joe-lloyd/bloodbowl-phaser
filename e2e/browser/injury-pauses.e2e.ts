import { test, expect } from "../support/padTest";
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
    (${PITCH_SCENE}).events.on("resume", () => window.__injurySteps.push("play resumed"));
  })()`);
  await app.hud.chooseBlockResult("pow");
  await expect(page.getByRole("heading", { name: "Choose a push square" })).toBeVisible();
  await expect(page.getByLabel("Pitch speed")).toHaveText("0.00×");
  expect(await page.evaluate("window.__injurySteps")).toEqual([]);
  expect(await app.bridge.pitchHighlights()).toContainEqual({ x: 9, y: 7 });
  await app.pitch.clickSquare({ x: 9, y: 7 });
  await expect(page.getByTestId("follow-up-yes")).toBeVisible();
  await expect(page.getByLabel("Pitch speed")).toHaveText("0.00×");
  expect(await page.evaluate("window.__injurySteps")).toEqual([]);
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

test("Run the planned pass and hold the throw until the coach picks an interceptor", async ({ page }) => {
  await page.goto("/sand-box?pauseLab&scenario=lab-pass&seed=44");
  await expect(page.getByRole("button", { name: "400", exact: true })).toHaveAttribute("aria-pressed", "true");
  const speed = page.getByLabel("Pitch speed");
  await expect(speed).toHaveText("1.00×");
  await page.getByRole("button", { name: "Go", exact: true }).click();
  const options = page.getByTestId("interception-dialog").getByRole("button");
  await expect(options).toHaveCount(3);
  await expect(speed).toHaveText("0.00×");
  const stayedPaused = await page.evaluate<boolean>(`new Promise(resolve => {
    const scene = ${PITCH_SCENE};
    scene.events.once("resume", () => resolve(false));
    setTimeout(() => resolve(scene.sys.isPaused()), 1000);
  })`);
  expect(stayedPaused).toBe(true);
  await page.evaluate(`(() => {
    const scene = ${PITCH_SCENE};
    window.__interceptionSteps = [];
    scene.events.once("resume", () => window.__interceptionSteps.push("resume"));
    window.eventBus.on("ui:diceThrow", ({ stage, rollType }) => {
      if (stage === "thrown" && rollType.startsWith("Interception"))
        window.__interceptionSteps.push(scene.sys.isPaused());
    });
  })()`);
  await options.nth(1).click();
  await expect.poll(() => page.evaluate("window.__interceptionSteps")).toEqual(["resume", true]);
});

for (const { runner, scenario, seed, to, rerolls, ending } of [
  { runner: "a dodger who fails his re-roll too", scenario: "dodge-reroll", seed: 94, to: { x: 15, y: 3 }, rerolls: [true], ending: ["casualty"] },
  {
    runner: "the ball carrier", scenario: "score-run-dodge-rush", seed: 45, to: { x: 13, y: 5 }, rerolls: [],
    ending: ["Bounce Direction", "bounce"],
  },
]) {
  test(`Play a turn: ${runner} is seen hit and falling before any dice decide how badly he is hurt`, async ({ page }) => {
    const app = new GameApp(page);
    await app.sandbox.open({ scenario, seed });
    await app.pitch.waitForCameraToSettle();
    const markerId = await app.bridge.resolveRef("team2:0");
    await app.hud.declareAction("team1:0", "move");
    await page.evaluate(`(() => {
      const marker = (${PITCH_SCENE}).playerSprites.get("${markerId}");
      const steps = window.__fallSteps = [];
      const play = marker.playAction.bind(marker);
      marker.playAction = (action, ...rest) => {
        steps.push(action);
        return play(action, ...rest);
      };
      window.eventBus.on("ui:pitchCue", cue => steps.push(cue));
      window.eventBus.on("ui:diceThrow", ({ stage, rollType }) => {
        if (stage === "thrown" && !rollType.startsWith("Dodge")) steps.push(rollType.split(" (")[0]);
      });
      window.eventBus.on("playerCasualtyInflicted", () => steps.push("casualty"));
    })()`);
    await app.pitch.clickSquare(to);
    await app.pitch.clickSquare(to);
    for (const accept of rerolls) await app.hud.answerReroll(accept);

    await expect.poll(() => page.evaluate("window.__fallSteps"), { timeout: 30_000 }).toEqual([
      "swing", "land", "Armour Roll", "Injury Roll", ...ending,
    ]);
  });
}
