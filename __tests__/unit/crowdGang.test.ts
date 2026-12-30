import { describe, expect, it } from "vitest";
import { BRAWL_MS, crowdSideOf, facingOf, GANG, squareAt, thugPose, THUGS, VICTIM } from "../../src/game/presentation/crowdGang";

const top = crowdSideOf({ x: 4, y: 0 }, { x: 4, y: -1 });

const reachTo = (offset: { x: number; y: number } | undefined, spot: { along: number; out: number }) => {
  const at = squareAt(top, spot);
  return offset ? Math.hypot(offset.x - at.x, offset.y - at.y) : Infinity;
};

describe("the gang in the crowd", () => {
  it.each([
    { edge: "the top sideline", exit: { x: 4, y: 0 }, into: { x: 5, y: -1 }, elf: "e", orc: "w", goblin: "s" },
    { edge: "the bottom sideline", exit: { x: 15, y: 10 }, into: { x: 15, y: 11 }, elf: "w", orc: "e", goblin: "n" },
    { edge: "the left end", exit: { x: 0, y: 2 }, into: { x: -1, y: 3 }, elf: "s", orc: "n", goblin: "e" },
    { edge: "the right end", exit: { x: 19, y: 9 }, into: { x: 20, y: 9 }, elf: "n", orc: "s", goblin: "w" },
  ])("shoves towards the middle over $edge, and the orc faces the elf", ({ exit, into, elf, orc, goblin }) => {
    const side = crowdSideOf(exit, into);
    expect([facingOf(side, GANG.elf.toward), facingOf(side, GANG.orc.toward), facingOf(side, GANG.goblin.toward)]).toEqual([elf, orc, goblin]);
  });

  it("shoves, punches, then kicks, each within reach of where the player is by then", () => {
    expect(thugPose("elf", GANG.elf.hits, top)?.frame).toBe("block/e/7");
    expect(thugPose("orc", GANG.orc.hits, top)?.frame).toBe("punch/w/3");
    expect(thugPose("goblin", GANG.goblin.hits, top)?.frame).toBe("kick/s/3");
    expect([GANG.elf.hits, GANG.orc.hits, GANG.goblin.hits]).toEqual([680, 1240, 2020]);

    expect(reachTo(thugPose("elf", GANG.elf.hits, top)?.offset, { along: 0, out: 0 })).toBeLessThan(0.6);
    expect(reachTo(thugPose("orc", GANG.orc.hits, top)?.offset, VICTIM.shoved)).toBeLessThan(0.6);
    expect(reachTo(thugPose("goblin", GANG.goblin.hits, top)?.offset, VICTIM.punched)).toBeLessThan(0.65);
  });

  it("keeps the goblin away until the player is falling, and sends everyone home", () => {
    expect(thugPose("goblin", GANG.goblin.arrives - 1, top)).toBeNull();
    for (const name of THUGS) {
      const home = thugPose(name, BRAWL_MS, top);
      expect(home?.alpha).toBe(0);
      expect(home?.frame).toMatch(/^run\/n\//);
    }
  });
});
