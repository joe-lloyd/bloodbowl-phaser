import { describe, expect, it } from "vitest";
import { placeBall } from "../../src/game/rules/balls";
import { northWithBallsAside, rig, stand, stateOf } from "../utils/deathbowlGame";

async function twoLooseBalls() {
  const game = await northWithBallsAside();
  const first = stand(game, ["seat0", 0], { at: { x: 10, y: 8 } });
  const second = stand(game, ["seat0", 1], { at: { x: 10, y: 10 } });
  stand(game, ["seat0", 2], { at: { x: 4, y: 9 } });
  placeBall(stateOf(game), 0, { x: 11, y: 8 });
  placeBall(stateOf(game), 1, { x: 11, y: 10 });
  return { game, first, second };
}

describe("Secure the Ball once per Turn", () => {
  it("refuses a second Secure the Ball after one is resolved, even with a ball still loose", async () => {
    const { game, first, second } = await twoLooseBalls();
    const team = stateOf(game).activeTeamId;
    const declared = await game.execute({ type: "declare-action", playerId: first.id, action: "secureBall" });
    expect(declared.ok).toBe(true);
    rig(game, [6, 6, 6]);
    const secured = await game.execute({ type: "move", playerId: first.id, path: [{ x: 11, y: 8 }] });
    expect(secured.ok).toBe(true);
    expect(stateOf(game).activeTeamId).toBe(team);

    const again = await game.execute({ type: "declare-action", playerId: second.id, action: "secureBall" });
    expect(again.ok).toBe(false);
    const moveInstead = await game.execute({ type: "declare-action", playerId: second.id, action: "move" });
    expect(moveInstead.ok).toBe(true);
  });
});
