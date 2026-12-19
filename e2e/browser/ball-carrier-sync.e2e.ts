import { test, expect } from "@playwright/test";
import { GameApp } from "../support/pages/game";

const END_ZONE = { x: 19, y: 5 };
const SCORING_SEED = 2;

interface Point {
  x: number;
  y: number;
}

interface Frame {
  ball: Point | null;
  carrier: Point;
}

const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 0.5;

test("Play a turn: the carrier dodges, runs and rushes into the End Zone with the ball in hand the whole way", async ({
  page,
}) => {
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "score-run-dodge-rush", seed: SCORING_SEED });
  await app.pitch.waitForCameraToSettle();
  const carrierId = await app.bridge.resolveRef("team1:0");
  await page.evaluate(`(() => {
    const scene = window.game.scene.getScenes(true).find((candidate) => candidate.playerSprites);
    const carrier = scene.playerSprites.get("${carrierId}");
    window.__frames = [];
    const watch = () => {
      const ball = scene.ballSprite;
      window.__frames.push({
        ball: ball?.active ? { x: ball.x, y: ball.y } : null,
        carrier: { x: carrier.x, y: carrier.y },
      });
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  })()`);
  const goal = await page.evaluate<Point>(`
    window.game.scene.getScenes(true).find((c) => c.playerSprites).pitch.getPixelPosition(${String(END_ZONE.x)}, ${String(END_ZONE.y)})
  `);

  await app.hud.declareAction("team1:0", "move");
  await app.pitch.clickSquare(END_ZONE);
  await app.pitch.clickSquare(END_ZONE);

  const scoredAt = (frames: Frame[]) => frames.findIndex(({ carrier }) => near(carrier, goal));
  const scoredFrame = async () => scoredAt(await page.evaluate<Frame[]>("window.__frames"));
  const touchdowns = async () => {
    const events = await app.bridge.events();
    return events.filter(({ name }) => name === "touchdown").length;
  };
  await expect.poll(scoredFrame, { timeout: 30_000 }).toBeGreaterThan(0);
  await expect.poll(touchdowns).toBe(1);

  const seen = await page.evaluate<Frame[]>("window.__frames");
  const firstApart = seen
    .filter(({ ball, carrier }) => ball !== null && !near(ball, carrier))
    .slice(0, 3);
  const ballInEndZone = seen.findIndex(({ ball }) => ball !== null && near(ball, goal));
  expect(firstApart).toEqual([]);
  expect(ballInEndZone).toBe(scoredAt(seen));
});
