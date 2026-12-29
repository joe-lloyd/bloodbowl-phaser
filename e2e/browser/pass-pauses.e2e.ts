import { test, expect } from "../support/padTest";
import { GameApp } from "../support/pages/game";
import { PITCH_SCENE } from "../support/pitchScene";

test("Play a turn: pause a pass over the interceptor, then hold the dropped catch through the bounce roll", async ({ page }) => {
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "hail-mary-no-intercept", seed: 44 });
  await app.pitch.waitForCameraToSettle();
  await page.evaluate(`(() => {
    const scene = ${PITCH_SCENE};
    const ball = scene.ballSprite;
    const at = (x, y) => {
      const spot = scene.pitch.getPixelPosition(x, y);
      return Math.hypot(ball.x - spot.x, ball.y - spot.y) < 1;
    };
    window.__passStops = [];
    window.eventBus.on("ui:pitchCue", cue => window.__passStops.push(cue));
    scene.events.on("pause", () => {
      window.__passStops.push({
        square: [4, 7, 10].find(x => at(x, 5)),
        aboveHead: ball.altitude > 2,
      });
    });
    window.__bounceFinished = () => at(10, 6) && ball.altitude === 0;
  })()`);

  await app.pitch.clickPlayer("team1:0");
  await app.hud.actionButton("pass").click();
  await app.pitch.clickPlayer("team1:1");
  expect(await page.evaluate("window.__passStops")).toEqual([]);
  await page.getByTestId("action-plan-go").click();
  await page.getByTestId("interception-dialog").getByRole("button").first().click();

  await expect.poll(() => page.evaluate<boolean>("window.__bounceFinished()"), { timeout: 30_000 }).toBe(true);
  expect(await page.evaluate("window.__passStops")).toEqual([
    { square: 4, aboveHead: false },
    "throw",
    { square: 7, aboveHead: true },
    { square: 10, aboveHead: false },
    "bounce",
  ]);
});
