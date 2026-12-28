import * as fc from "fast-check";
import { expect, it } from "vitest";
import { getAvailableRosterNames } from "../../../src/data/RosterTemplates";
import { recordCasualty, sufferLastingInjury } from "../../../src/game/operations/injuryVerdict";
import { CasualtyGrade, lastingInjury } from "../../../src/game/rules/injuryTables";
import { EventBus } from "../../../src/services/EventBus";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import type { Player } from "../../../src/types/Player";
import { playerValue } from "../../../src/types/Team";
import { learn, lesson, type Lesson } from "../../utils/playerCareer";
import { reloadTeam, rosterTeam } from "../../utils/rosterTeams";

interface Casualty {
  readonly grade: CasualtyGrade;
  readonly d6: number;
}

const casualty: fc.Arbitrary<Casualty> = fc.record({
  grade: fc.constantFrom(CasualtyGrade.SERIOUSLY_HURT, CasualtyGrade.SERIOUS_INJURY, CasualtyGrade.LASTING_INJURY),
  d6: fc.integer({ min: 1, max: 6 }),
});

interface Season {
  readonly lessons: Lesson[];
  readonly casualties: Casualty[];
  readonly spp: number;
}

const season: fc.Arbitrary<Season> = fc.record({
  lessons: fc.array(lesson, { maxLength: 6 }),
  casualties: fc.array(casualty, { maxLength: 4 }),
  spp: fc.nat({ max: 60 }),
});

function suffer(player: Player, { grade, d6 }: Casualty): void {
  recordCasualty(player, grade);
  const lasting = lastingInjury(d6);
  if (grade === CasualtyGrade.LASTING_INJURY && player.stats[lasting.stat] > 0) sufferLastingInjury(player, lasting, new EventBus());
}

function live(player: Player, { lessons, casualties, spp }: Season): void {
  player.spp = 1000;
  for (const taken of lessons) learn(player, taken);
  for (const hurt of casualties) suffer(player, hurt);
  player.spp = spp;
}

const condition = (player: Player) => ({
  id: player.id,
  stats: player.stats,
  skills: player.skills.map(({ type }) => type),
  injuries: player.injuries,
  spp: player.spp,
  level: player.level,
  value: playerValue(player),
  keywords: player.keywords,
  primary: player.primary,
  secondary: player.secondary,
});

it("brings every player back as saved, whatever they learned and suffered", async () => {
  await fc.assert(
    fc.property(fc.constantFrom(...getAvailableRosterNames()), fc.array(season, { minLength: 1, maxLength: 4 }), (rosterName, seasons) => {
      const team = rosterTeam("Survivors", rosterName);
      for (const [index, player] of team.players.entries()) {
        live(player, fixtureValue(seasons[index % seasons.length]));
      }
      expect(reloadTeam(team).players.map((player) => condition(player))).toEqual(team.players.map((player) => condition(player)));
    })
  );
});
