import { z } from "zod";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { EmittedEvent } from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GameEventNames } from "../../src/types/events";
import { type Scenario } from "../../src/types/Scenario";
import { PlayerStatus } from "../../src/types/Player";
import { playerBoxOf } from "../../src/game/rules/playerLocation";
import { findBoardStateConflicts } from "../../src/game/presentation/boardState";

const KO_SEED = 25;
const CASUALTY_SEED = 10;
const SENT_OFF_SEED = 5;

const StatusChange = z.object({
  id: z.string().exactOptional(),
  status: z.string().exactOptional(),
});

const statusChanges = (events: EmittedEvent[]) =>
  events
    .filter((e) => e.name === GameEventNames.PlayerStatusChanged)
    .map((e) => StatusChange.parse(e.data));

function foulScenario(id: string): Scenario {
  return {
    id,
    name: id,
    description: "",
    setup: {
      team1Placements: [{ playerIndex: 0, x: 10, y: 5 }],
      team2Placements: [
        { playerIndex: 0, x: 11, y: 5, status: PlayerStatus.PRONE },
      ],
      activeTeam: "team1",
      phase: GamePhase.PLAY,
      subPhase: SubPhase.TURN_RECEIVING,
      ballPosition: { x: 1, y: 1 },
    },
  };
}

async function runFoul(id: string, seed: number) {
  const game = new HeadlessGame({ scenario: foulScenario(id), seed });
  const fouler = game.ctx.teams[0].players[0];
  const target = game.ctx.teams[1].players[0];

  await game.execute({
    type: "declare-action",
    playerId: fixtureValue(fouler).id,
    action: "foul",
  });
  const response = await game.execute({
    type: "foul",
    playerId: fixtureValue(fouler).id,
    x: 11,
    y: 5,
  });

  return { game, fouler, target, response };
}

describe("A foul-caused KO reaches the KO box", () => {
  it("clears the pitch square, sets KO, and emits PlayerStatusChanged", async () => {
    const { game, target, response } = await runFoul("foul-ko", KO_SEED);

    expect(fixtureValue(target).status).toBe(PlayerStatus.KO);
    expect(playerBoxOf(fixtureValue(target))).toBe("ko");
    expect(fixtureValue(target).gridPosition).toBeUndefined();
    expect(
      findBoardStateConflicts(game.ctx.gameService.getState(), [
        ...game.ctx.teams[0].players,
        ...game.ctx.teams[1].players,
      ])
    ).toEqual([]);
    expect(statusChanges(response.events)).toContainEqual({
      id: fixtureValue(target).id,
      status: PlayerStatus.KO,
    });
  });
});

describe("A foul-caused Casualty reaches dead-and-injured", () => {
  it("removes the target from the pitch into the casualty box", async () => {
    const { game, target, response } = await runFoul(
      "foul-casualty",
      CASUALTY_SEED
    );

    expect(fixtureValue(target).status).toBe(PlayerStatus.INJURED);
    expect(playerBoxOf(fixtureValue(target))).toBe("casualty");
    expect(fixtureValue(target).gridPosition).toBeUndefined();
    expect(
      findBoardStateConflicts(game.ctx.gameService.getState(), [
        ...game.ctx.teams[0].players,
        ...game.ctx.teams[1].players,
      ])
    ).toEqual([]);
    expect(response.events.map((e) => e.name)).toContain(
      GameEventNames.PlayerCasualtyInflicted
    );
    expect(statusChanges(response.events).map((c) => c.id)).toContain(
      fixtureValue(target).id
    );
  });
});

describe("A sent-off player leaves the pitch", () => {
  it("removes the fouling player from the pitch into the sent-off box", async () => {
    const { game, fouler, response } = await runFoul(
      "foul-sendoff",
      SENT_OFF_SEED
    );

    expect(fixtureValue(fouler).status).toBe(PlayerStatus.REMOVED);
    expect(playerBoxOf(fixtureValue(fouler))).toBe("sent-off");
    expect(fixtureValue(fouler).gridPosition).toBeUndefined();
    expect(
      findBoardStateConflicts(game.ctx.gameService.getState(), [
        ...game.ctx.teams[0].players,
        ...game.ctx.teams[1].players,
      ])
    ).toEqual([]);
    expect(statusChanges(response.events)).toContainEqual({
      id: fixtureValue(fouler).id,
      status: PlayerStatus.REMOVED,
    });
  });
});
