import { expect } from "@playwright/test";
import type { GameApp } from "./pages/game";

export async function pushIntoTheCrowd(app: GameApp): Promise<void> {
  await app.hud.declareAction("team1:0", "block");
  await app.pitch.clickPlayer("team2:0");
  await app.hud.rollBlockDice();

  await expect(app.hud.followUpDialog()).toBeVisible({ timeout: 15_000 });
  await app.hud.answerFollowUp(false);
}
