import { describe, expect, it } from "vitest";
import { readBoard } from "../../src/simulation/ai/board";
import { knockdownPoints } from "../../src/simulation/ai/chance";
import { features, handOverScore } from "../../src/simulation/ai/evaluate";
import type { Player } from "../../src/types/Player";
import { getSkill, SkillType } from "../../src/types/Skills";
import { northWithBallsAside, stand } from "../utils/deathbowlGame";

const plain = (player: Player, ...skills: SkillType[]) => {
  player.stats = { MA: 6, ST: 3, AG: 3, PA: 4, AV: 8 };
  player.skills = skills.map((skill) => getSkill(skill));
  return player;
};

async function scoresWith(points: Record<string, number>) {
  const game = await northWithBallsAside();
  game.ctx.gameService.getState().points = { seat0: 20, seat1: 30, seat2: 10, seat3: 10, ...points };
  const board = readBoard(game, "seat0");
  return { score: handOverScore(board) ?? NaN, gap: features(board).meanGap };
}

describe("the coach counts Deathbowl points", () => {
  it("prices a knock-down by the stun, knock-out or casualty it can earn", async () => {
    const game = await northWithBallsAside();
    const hitter = plain(stand(game, ["seat0", 0], { at: { x: 10, y: 8 } }));
    const target = plain(stand(game, ["seat1", 0], { at: { x: 10, y: 9 } }));
    expect(knockdownPoints(hitter, target)).toBeCloseTo((15 / 36) * (1 + 15 / 36 + 3 * (6 / 36)), 9);
    plain(hitter, SkillType.MIGHTY_BLOW);
    const helped = 1 + 21 / 36 + 3 * (10 / 36);
    const alone = 1 + 15 / 36 + 3 * (6 / 36);
    expect(knockdownPoints(hitter, target)).toBeCloseTo((15 / 36) * helped + (6 / 36) * alone, 9);
  });

  it("measures itself against the average rival, not only the leader", async () => {
    const before = await scoresWith({});
    const after = await scoresWith({ seat3: 25 });
    expect(before.gap).toBeCloseTo(2 - 5 / 3, 9);
    expect(after.gap).toBeCloseTo(before.gap - 0.5, 9);
    expect(after.score).toBeLessThan(before.score - 0.2);
  });
});
