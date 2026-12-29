import { test, expect } from "../support/padTest";
import { GameApp } from "../support/pages/game";

test("Play a turn: a lone block die and a lone push square are taken for the coach, who is asked only about the follow-up", async ({
  page,
}) => {
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "crowd-surf", seed: 1 });
  await app.pitch.waitForCameraToSettle();

  await app.hud.declareAction("team1:0", "block");
  await app.pitch.clickPlayer("team2:0");
  await app.hud.rollBlockDice();

  await expect(app.hud.followUpDialog()).toBeVisible({ timeout: 15_000 });
  await app.hud.answerFollowUp(false);
  await expect(app.pitch.squareOf("team2:0")).rejects.toThrow(
    "team2:0 is not on the pitch"
  );
  expect(await app.pitch.squareOf("team1:0")).toEqual({ x: 9, y: 0 });
});
