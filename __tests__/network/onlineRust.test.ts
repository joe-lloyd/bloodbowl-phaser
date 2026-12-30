import { describe, expect, it } from "vitest";
import { activateMatchFormat, SEVENS_FORMAT } from "../../src/game/variants/activeMatch";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import { deathbowlGame } from "../utils/deathbowlGame";
import { Mirror } from "../../src/rust/Mirror";
import { revive } from "../../src/rust/revive";
import { createSimGame } from "../../src/simulation/runMatch";
import { RosterName } from "../../src/types/Team";
import { GameEventNames } from "../../src/types/events";

function initialPosition(game: HeadlessGame) {
  const { snapshot, teams, matchStats } = game.matchSave();
  return {
    teams,
    first: {
      state: snapshot,
      matchStats,
      turnManager: game.ctx.gameService.captureTurnManagerState(),
      players: [],
      teams: [],
      pending: null,
    },
  };
}

function restoredBoard() {
  const game = createSimGame(883, [RosterName.HUMAN, RosterName.ORC], 2, "sevens-lineup");
  return new Mirror(initialPosition(game));
}

describe("Rust match events", () => {
  it("seats all four Deathbowl teams when the last screen used a Sevens pitch", () => {
    const opening = initialPosition(deathbowlGame());
    activateMatchFormat(SEVENS_FORMAT);
    const board = new Mirror(opening);
    expect(board.seating.kind).toBe("four");
    expect(board.seating.seats).toHaveLength(4);
  });

  it("clears the opponent's pass prompt without sending an undefined player", () => {
    const board = restoredBoard();
    const aim = { playerId: board.teams[0].players[0]?.id, rolls: [{ type: "pass", target: 4 }] };
    expect(revive(GameEventNames.UI_PassAimed, aim, board)).toEqual(aim);
    expect(revive(GameEventNames.UI_PassAimed, undefined, board)).toBeNull();
    expect(revive(GameEventNames.UI_SyncBoard, undefined, board)).toBeUndefined();
  });

  it("updates the same HUD state after resuming and receiving partial changes", () => {
    const board = restoredBoard();
    const shown = board.state;
    const home = board.teams[0].id;
    board.update({ state: { score: { ...shown.score, [home]: 2 } } });
    board.update({ state: { activeTeamId: home } });
    expect(shown.score[home]).toBe(2);
    expect(shown.activeTeamId).toBe(home);
    expect(revive(GameEventNames.GameStateRestored, undefined, board)).toBe(shown);
  });
});
