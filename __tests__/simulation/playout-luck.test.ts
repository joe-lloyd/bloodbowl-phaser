import { describe, expect, it } from "vitest";
import { watchLuck } from "../../src/simulation/ai/playoutLuck";
import { createSimGame } from "../../src/simulation/runMatch";
import { GameEventNames } from "../../src/types/events";
import { RosterName } from "../../src/types/Team";

function dodgeLuck(dodger: 0 | 1, target: number, passed: boolean) {
  const game = createSimGame(1, [RosterName.HUMAN, RosterName.ORC], 3);
  const luck = watchLuck(game, game.ctx.teams[0].id);
  game.ctx.eventBus.emit(GameEventNames.DiceRoll, {
    rollType: "Dodge",
    diceType: "d6",
    teamId: game.ctx.teams[dodger].id,
    value: passed ? 6 : 1,
    total: passed ? 6 : 1,
    description: "",
    resultState: passed ? "success" : "failure",
    context: { target, modifier: 0 },
  });
  return luck();
}

describe("a playout's dice luck", () => {
  it("counts each roll against the chance its own target gave", () => {
    const evenPass = dodgeLuck(0, 4, true);

    expect(evenPass).toBeGreaterThan(0);
    expect(dodgeLuck(0, 4, false)).toBeCloseTo(-evenPass, 9);
    expect(dodgeLuck(0, 2, true)).toBeCloseTo(evenPass / 3, 9);
    expect(dodgeLuck(1, 4, true)).toBeLessThan(0);
  });
});
