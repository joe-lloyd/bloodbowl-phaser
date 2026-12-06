import { test, expect } from "@playwright/test";
import { GameEventNames } from "../../src/types/events";
import { GameApp } from "../support/pages/game";


test.describe("Start a match", () => {
  test("the menu reaches the pitch", async ({
    page,
  }) => {
    const app = new GameApp(page);
    await app.menu.open();
    await app.menu.playLocal();

    await expect(page).toHaveURL(/\/select-team/);
    await expect(
      page.getByRole("heading", { name: "Sevens", exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Home: choose team/ })
    ).toBeVisible();
  });
});

test.describe("Play a turn", () => {
  test("declare an action from the HUD and end the turn", async ({
    page,
  }) => {
    const app = new GameApp(page);
    await app.sandbox.open({ scenario: "basic-scrimmage", seed: 1 });

    const before = await app.bridge.phase();
    await app.hud.declareAction("team1:0", "move");

    await expect
      .poll(async () => {
        const snapshot = await app.bridge.snapshot();
        return snapshot.activePlayer?.action;
      })
      .toBe("move");

    const priorEvents = await app.bridge.events();
    const eventsBefore = priorEvents.length;
    await app.hud.endTurn().click();

    await expect
      .poll(async () => {
        const phase = await app.bridge.phase();
        return phase.activeTeamId;
      })
      .not.toBe(before.activeTeamId);
    const events = await app.bridge.events(eventsBefore);
    expect(events.map((event) => event.name)).toContain(
      GameEventNames.TurnStarted
    );
  });

  test("throw a block through the canvas and resolve the dice", async ({
    page,
  }) => {
    const app = new GameApp(page);

    await app.sandbox.open({ scenario: "chain-push", seed: 1 });

    await app.hud.declareAction("team1:0", "block");

    await app.pitch.clickPlayer("team2:0");

    await app.hud.rollBlockDice();
    await expect
      .poll(async () => {
        const logged = await app.bridge.events();
        return logged.some(
          (event) => event.name === GameEventNames.BlockDiceRolled
        );
      })
      .toBe(true);

    await app.hud.chooseBlockDie(0);

    await expect(app.hud.blockDiceDialog()).toBeHidden();
  });

  test("push a player back, then answer the follow-up prompt from the HUD", async ({ page }) => {
    const app = new GameApp(page);
    await app.sandbox.open({ scenario: "basic-scrimmage", seed: 1 });

    await app.hud.declareAction("team1:0", "block");
    await app.pitch.clickPlayer("team2:0");
    await app.hud.rollBlockDice();
    await app.hud.chooseBlockResult("push");
    await app.pitch.clickSquare({ x: 11, y: 5 });

    await app.hud.answerFollowUp(false);
    await expect
      .poll(async () => app.pitch.squareOf("team2:0"))
      .toEqual({ x: 11, y: 5 });
    await expect(app.hud.blockDiceDialog()).toBeHidden();
  });
});
