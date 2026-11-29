import { expect, it } from "vitest";
import { SCENARIOS } from "../../src/data/scenarios";
import { departPitch } from "../../src/game/presentation/pitchExitQueue";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { GameEventNames } from "../../src/types/events";
import { PlayerStatus } from "../../src/types/Player";

it("a kick hits three opponents before releasing the injured players' crews", async () => {
  const scenario = fixtureValue(
    SCENARIOS.find(({ id }) => id === "kick-team-mate-three-crashes")
  );
  const game = new HeadlessGame({ scenario, seed: scenario.seed });
  const { eventBus } = game.ctx;
  const log: string[] = [];

  eventBus.on(GameEventNames.PlayerThrowGesture, ({ mode }) => {
    log.push(mode);
  });
  eventBus.on(GameEventNames.PlayerMoved, ({ thrown, to, presentationId }) => {
    if (!thrown) return;
    expect(presentationId).toMatch(/^teammate-flight-/);
    log.push(`flight to ${String(to.x)},${String(to.y)}`);
  });
  eventBus.on(GameEventNames.PlayerKnockedDown, ({ playerId }) => {
    log.push(`hit ${playerId}`);
  });
  eventBus.on(GameEventNames.PlayerStatusChanged, (player) => {
    if (player.teamId !== "team2") return;
    if (
      player.status !== PlayerStatus.KO &&
      player.status !== PlayerStatus.DEAD
    )
      return;
    log.push(`${player.id} ${player.status}`);
    departPitch(eventBus, (delayMs) => {
      log.push(`crew for ${player.id} after ${String(delayMs)} ms`);
    });
  });

  const throwerId = "team1-player-3";
  const declaration = await game.execute({
    type: "declare-action",
    playerId: throwerId,
    action: "throwTeamMate",
  });
  expect(declaration.ok).toBe(true);
  const kick = await game.execute({
    type: "throw-teammate",
    throwerId,
    teammateId: "team1-player-4",
    x: 14,
    y: 5,
  });
  expect(kick.ok).toBe(true);
  expect(log).toEqual([
    "kick",
    "flight to 15,5",
    "hit team2-player-2",
    "team2-player-2 KO",
    "flight to 14,5",
    "hit team2-player-1",
    "team2-player-1 Dead",
    "flight to 14,6",
    "hit team2-player-4",
    "flight to 14,5",
    "hit team1-player-4",
    "crew for team2-player-2 after 0 ms",
    "crew for team2-player-1 after 180 ms",
  ]);
});
