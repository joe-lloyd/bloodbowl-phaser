import { test, expect } from "@playwright/test";
import { pushIntoTheCrowd } from "../support/crowdSurf";
import { GameApp } from "../support/pages/game";
import { PITCH_SCENE } from "../support/pitchScene";

const THROWN_IN_SEED = 2;

interface Frame {
  row: number;
  altitude: number;
}

const isOut = (frame: Frame | null) => frame !== null && frame.row < -0.6;
const isHeld = (frame: Frame | null) => isOut(frame) && frame !== null && frame.altitude > 0.4;

function cameBack(seen: (Frame | null)[]): boolean {
  const last = seen.at(-1);
  return seen.some((frame) => isOut(frame)) && last !== undefined && last !== null && last.row >= 0;
}

test.use({ contextOptions: { reducedMotion: "no-preference" } });

test("Play a turn: a carrier goes into the crowd, and someone there picks the ball up and throws it back in plain sight", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "crowd-surf", seed: THROWN_IN_SEED });
  await app.pitch.waitForCameraToSettle();
  await page.evaluate(`(() => {
    const scene = ${PITCH_SCENE};
    const [origin, across, down] = [scene.square(0, 0), scene.square(1, 0), scene.square(0, 1)];
    const a = { x: across.x - origin.x, y: across.y - origin.y };
    const b = { x: down.x - origin.x, y: down.y - origin.y };
    const rowOf = ({ x, y }) => (a.x * (y - origin.y) - a.y * (x - origin.x)) / (a.x * b.y - a.y * b.x);
    window.__frames = [];
    const watch = () => {
      const ball = scene.ball();
      window.__frames.push(ball && { row: rowOf(ball), altitude: ball.altitude });
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  })()`);

  await pushIntoTheCrowd(app);

  const frames = () => page.evaluate<(Frame | null)[]>("window.__frames");
  await expect.poll(async () => cameBack(await frames()), { timeout: 60_000 }).toBe(true);

  const seen = await frames();
  expect(seen.filter((frame) => frame === null)).toEqual([]);
  expect(seen.filter((frame) => isHeld(frame)).length).toBeGreaterThan(0);
});
