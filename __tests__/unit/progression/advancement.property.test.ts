import * as fc from "fast-check";
import { expect, it } from "vitest";
import { getAvailableRosterNames } from "../../../src/data/RosterTemplates";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { playerValue } from "../../../src/types/Team";
import { learn, lesson } from "../../utils/playerCareer";
import { rosterTeam } from "../../utils/rosterTeams";

const LIMITS = { MA: 9, ST: 8, AG: 1, PA: 1, AV: 11 };

const career = fc.record({
  rosterName: fc.constantFrom(...getAvailableRosterNames()),
  position: fc.nat(),
  lessons: fc.oneof(fc.array(lesson, { maxLength: 6 }), lesson.map((taken) => Array.from({ length: 6 }, () => taken))),
});

it("accounts for every SPP and gold piece and passes no limit, whatever a player learns", async () => {
  await fc.assert(
    fc.property(career, ({ rosterName, position, lessons }) => {
      const { players } = rosterTeam("Learners", rosterName);
      const player = fixtureValue(players[position % players.length]);
      player.spp = 200;
      const hiredFor = playerValue(player);
      for (const taken of lessons) learn(player, taken);
      const learned = fixtureValue(player.advancements);
      expect(player.spp).toBeGreaterThanOrEqual(0);
      expect(player.spp + learned.reduce((sum, { sppCost }) => sum + sppCost, 0)).toBe(200);
      expect(playerValue(player)).toBe(hiredFor + learned.reduce((sum, { valueIncrease }) => sum + valueIncrease, 0));
      expect(new Set(player.skills.map(({ type }) => type)).size).toBe(player.skills.length);
      expect(Math.max(0, ...Object.values(fixtureValue(player.characteristicAdvances)))).toBeLessThanOrEqual(2);
      const { stats, baseStats } = player;
      expect({
        MA: Math.min(stats.MA, Math.max(LIMITS.MA, baseStats.MA)),
        ST: Math.min(stats.ST, Math.max(LIMITS.ST, baseStats.ST)),
        AG: Math.max(stats.AG, Math.min(LIMITS.AG, baseStats.AG)),
        PA: Math.max(stats.PA, Math.min(LIMITS.PA, baseStats.PA)),
        AV: Math.min(stats.AV, Math.max(LIMITS.AV, baseStats.AV)),
      }).toEqual(stats);
    }),
    { numRuns: 500 }
  );
});
