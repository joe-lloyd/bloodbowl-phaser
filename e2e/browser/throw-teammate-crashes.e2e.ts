import { test, expect } from "@playwright/test";
import { GameApp } from "../support/pages/game";
import { GameEventNames } from "../../src/types/events";

for (const { mode, thrower } of [
  { mode: "throw", thrower: "team1:0" },
  { mode: "kick", thrower: "team1:2" },
]) {
  test(`${mode} team-mate lands each hit before the crews leave`, async ({
    page,
  }) => {
    const app = new GameApp(page);
    await app.sandbox.open({
      scenario: `${mode}-team-mate-three-crashes`,
    });
    await app.pitch.waitForCameraToSettle();
    const [first, second, third, mate] = await Promise.all(
      ["team2:1", "team2:0", "team2:3", "team1:3"].map((ref) =>
        app.sandbox.bridge.resolveRef(ref)
      )
    );
    const beats = await page.evaluateHandle(
      (names) => {
        const log: string[] = [];
        let impactAt: number | undefined;
        globalThis.eventBus.on(names.gesture, (gesture: { mode: string }) => {
          log.push(gesture.mode);
        });
        const scenes = globalThis.game?.scene.getScenes(true) ?? [];
        for (const scene of scenes) {
          scene.events.on("addedtoscene", (object: { name: string }) => {
            if (object.name === "sideline:medic:0") log.push("crew departed");
          });
          scene.events.on("removedfromscene", (object: { name: string }) => {
            if (object.name === "sideline:medic:0") log.push("crew returned");
          });
        }
        globalThis.eventBus.on(
          names.move,
          (data: { thrown?: boolean; to: { x: number; y: number } }) => {
            if (!data.thrown) return;
            if (impactAt !== undefined && performance.now() - impactAt < 300)
              log.push("left too early");
            log.push(`fly ${String(data.to.x)},${String(data.to.y)}`);
          }
        );
        globalThis.eventBus.on(names.ack, (data: { id: string }) => {
          if (data.id.startsWith("teammate-flight-")) log.push("arrived");
        });
        globalThis.eventBus.on(names.hit, (data: { playerId: string }) => {
          impactAt = performance.now();
          log.push(data.playerId);
        });
        return log;
      },
      {
        gesture: GameEventNames.PlayerThrowGesture,
        move: GameEventNames.PlayerMoved,
        ack: GameEventNames.UI_PresentationAcknowledged,
        hit: GameEventNames.PlayerKnockedDown,
      }
    );

    await app.hud.declareAction(thrower, "throwTeamMate");
    await app.pitch.clickPlayer("team1:3");
    await app.pitch.clickSquare({ x: 14, y: 5 });

    const expected = [
      mode,
      "fly 15,5",
      "arrived",
      first,
      "fly 14,5",
      "arrived",
      second,
      "fly 14,6",
      "arrived",
      third,
      "fly 14,5",
      "arrived",
      mate,
      "crew departed",
      "crew departed",
    ];
    await expect
      .poll(
        async () => {
          const log = await beats.jsonValue();
          return log.slice(0, expected.length);
        },
        { timeout: 30_000 }
      )
      .toEqual(expected);
    await expect
      .poll(async () => {
        const log = await beats.jsonValue();
        return log.filter((beat) => beat === "crew returned").length;
      })
      .toBeGreaterThanOrEqual(2);
  });
}
