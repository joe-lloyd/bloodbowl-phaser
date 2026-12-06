import { fixtureValue } from "../../src/testing/fixtureValue";
import { test, expect } from "@playwright/test";
import { GameApp } from "../support/pages/game";

test("Play a turn: a blocker who follows up walks into the square once when the board refreshes first", async ({
  page,
}) => {
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "block-injury-ko", seed: 69 });
  const [defenders, attackers] = await app.bridge.teams();
  const blocker = fixtureValue(attackers.players[0]).id;
  const victim = fixtureValue(defenders.players[3]).id;
  await app.pitch.waitForCameraToSettle();
  await page.evaluate(`(() => {
    const scene = window.game.scene.getScenes(true)
      .find((candidate) => candidate.playerSprites);
    const victim = scene.gameService.getPlayerById("${victim}");
    victim.skills = victim.skills.filter((skill) => !JSON.stringify(skill).includes("Fend"));
    const sprite = scene.playerSprites.get("${blocker}");
    window.__blockerX = [];
    window.eventBus.on("playerMoved", (moved) => {
      if (moved.playerId === "${blocker}") scene.refreshDugouts();
    });
    const watch = () => {
      if (window.__blockerX.at(-1) !== sprite.x) window.__blockerX.push(sprite.x);
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  })()`);

  await app.hud.declareAction("team2:0", "block");
  await app.pitch.clickPlayer("team1:3");
  await app.hud.rollBlockDice();
  await app.hud.chooseBlockResult("pow");
  await app.pitch.clickSquare({ x: 9, y: 7 });
  await app.hud.answerFollowUp(true);

  const target = await page.evaluate<number>(`
    window.game.scene.getScenes(true).find((c) => c.playerSprites).pitch.getPixelPosition(10, 7).x
  `);
  await expect
    .poll(() => page.evaluate<number | undefined>("window.__blockerX.at(-1)"))
    .toBeCloseTo(target, 0);
  const xs = await page.evaluate<number[]>("window.__blockerX");
  const backwards = xs.slice(1).filter((x, i) => x > fixtureValue(xs[i]) + 0.5);
  expect(backwards).toEqual([]);
});
