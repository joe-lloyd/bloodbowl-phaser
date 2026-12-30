import { test, expect } from "@playwright/test";
import { pushIntoTheCrowd } from "../support/crowdSurf";
import { GameApp } from "../support/pages/game";

test("Play a turn: a lone block die and a lone push square are taken for the coach, who is asked only about the follow-up", async ({
  page,
}) => {
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "crowd-surf", seed: 1 });
  await app.pitch.waitForCameraToSettle();

  await pushIntoTheCrowd(app);
  await expect(app.pitch.squareOf("team2:0")).rejects.toThrow(
    "team2:0 is not on the pitch"
  );
  expect(await app.pitch.squareOf("team1:0")).toEqual({ x: 9, y: 0 });
});
