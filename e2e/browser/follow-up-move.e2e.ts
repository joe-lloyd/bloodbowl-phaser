import { fixtureValue } from "../../src/testing/fixtureValue";
import { test, expect } from "@playwright/test";
import { GameApp } from "../support/pages/game";

test("Play a turn: a pushed player waits for the follow-up answer, then the blocker walks into the square once when the board refreshes first", async ({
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
    scene.gameService.placeBall(0, { x: 10, y: 7 });
    scene.reconcileBallVisual();
    const sprite = scene.playerSprites.get("${blocker}");
    const pushed = scene.playerSprites.get("${victim}");
    window.__blockerX = [];
    window.__victimX = [];
    window.__ballX = [];
    window.eventBus.on("playerMoved", (moved) => {
      if (moved.playerId === "${blocker}") scene.refreshDugouts();
    });
    const watch = () => {
      if (window.__blockerX.at(-1) !== sprite.x) window.__blockerX.push(sprite.x);
      if (window.__victimX.at(-1) !== pushed.x) window.__victimX.push(pushed.x);
      const ballX = scene.ballSprite?.x;
      if (window.__ballX.at(-1) !== ballX) window.__ballX.push(ballX);
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  })()`);

  await app.hud.declareAction("team2:0", "block");
  await app.pitch.clickPlayer("team1:3");
  await app.hud.rollBlockDice();
  await app.hud.chooseBlockResult("pow");
  const columnX = (x: number) =>
    page.evaluate<number>(`
      window.game.scene.getScenes(true).find((c) => c.playerSprites).pitch.getPixelPosition(${String(x)}, 7).x
    `);
  const victimXs = () =>
    page.evaluate<number[]>("window.__victimX.map((x) => Math.round(x))");
  const target = await columnX(10);
  const pushedTo = Math.round(await columnX(9));

  await app.pitch.clickSquare({ x: 9, y: 7 });
  await expect(app.hud.followUpDialog()).toBeVisible();
  expect(await victimXs()).toEqual([Math.round(target)]);
  const ballXs = () =>
    page.evaluate<number[]>("window.__ballX.map((x) => Math.round(x))");
  expect(await ballXs()).toHaveLength(1);
  await app.hud.answerFollowUp(true);
  await expect.poll(victimXs).toContain(pushedTo);
  await expect.poll(ballXs).toContain(pushedTo);

  await expect
    .poll(() => page.evaluate<number | undefined>("window.__blockerX.at(-1)"))
    .toBeCloseTo(target, 0);
  const xs = await page.evaluate<number[]>("window.__blockerX");
  const backwards = xs.slice(1).filter((x, i) => x > fixtureValue(xs[i]) + 0.5);
  expect(backwards).toEqual([]);
});
