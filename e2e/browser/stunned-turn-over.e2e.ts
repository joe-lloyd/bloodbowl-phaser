import { expect, test } from "@playwright/test";
import { GameApp } from "../support/pages/game";
import { fixtureValue } from "../../src/testing/fixtureValue";

test("Play a turn: a Stunned player turns over as the turn starts, offers no actions, and a team-mate can still act", async ({ page }) => {
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "dodge-reroll", seed: 8 });
  await page.evaluate(() => {
    const save = globalThis.__rustMatch?.capture();
    if (!save) throw new Error("Missing practice match");
    const [mine, theirs] = save.teams;
    const places = [
      { status: "Stunned", at: { x: 5, y: 3 } },
      { status: "Active", at: { x: 5, y: 6 } },
    ] as const;
    for (const [index, { status, at }] of places.entries()) {
      const player = mine.players[index];
      const shown = save.snapshot.teams[0]?.players.find(({ id }) => id === player?.id);
      if (!player || !shown) throw new Error("Missing practice player");
      player.status = status;
      Object.assign(shown, { status, position: at });
    }
    save.computer = { computerTeamId: theirs.id, difficulty: "standard" };
    localStorage.setItem("bloodbowl_local_match_save", JSON.stringify(save));
  });
  await page.goto("/play/computer");
  await app.pitch.waitForCanvas();
  await app.pitch.waitForCameraToSettle();
  const stunned = await app.bridge.resolveRef("team1:0");
  const { turn } = await app.bridge.snapshot();

  await app.hud.endTurn().click();
  await expect
    .poll(
      async () => {
        const snapshot = await app.bridge.snapshot();
        return snapshot.turn;
      },
      { timeout: 60_000 }
    )
    .toMatchObject({ teamId: turn.teamId, turnNumber: turn.turnNumber + 1, activatedPlayerIds: [stunned] });
  const { teams } = await app.bridge.snapshot();
  const player = teams[0]?.players.find(({ id }) => id === stunned);
  expect(fixtureValue(player).status).toBe("Prone");
  await app.pitch.waitForCameraToSettle();

  await app.pitch.clickPlayer("team1:0");
  await expect(page.getByText("Prone", { exact: true })).toBeVisible();
  await expect(app.hud.actionMenu()).toBeHidden();
  await app.pitch.clickPlayer("team1:1");
  await expect(app.hud.actionMenu()).toBeVisible();
});
