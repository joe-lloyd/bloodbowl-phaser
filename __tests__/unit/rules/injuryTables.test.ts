import { expect, it } from "vitest";
import {
  CasualtyGrade,
  InjuryBand,
  casualtyGrade,
  injuryBand,
  reduceCharacteristic,
} from "../../../src/game/rules/injuryTables";
import { type PlayerStats } from "../../../src/types/Player";

it.each([
  { table: "standard", total: 7, band: InjuryBand.STUNNED },
  { table: "standard", total: 8, band: InjuryBand.KO },
  { table: "beach-bowl", total: 9, band: InjuryBand.KO },
  { table: "beach-bowl", total: 10, band: InjuryBand.SERIOUS_KO },
] as const)("the $table injury table reads $total as $band", ({ table, total, band }) => {
  expect(injuryBand(table, "standard", total)).toBe(band);
});

it.each([
  { total: 10, grade: CasualtyGrade.SERIOUSLY_HURT },
  { total: 11, grade: CasualtyGrade.SERIOUS_INJURY },
  { total: 12, grade: CasualtyGrade.SERIOUS_INJURY },
  { total: 13, grade: CasualtyGrade.LASTING_INJURY },
])("a Casualty roll of $total is $grade", ({ total, grade }) => {
  expect(casualtyGrade(total)).toBe(grade);
});

it.each([
  { stat: "AG", worst: { MA: 6, ST: 3, AG: 6, PA: 4, AV: 8 } },
  { stat: "AV", worst: { MA: 6, ST: 3, AG: 3, PA: 4, AV: 3 } },
  { stat: "PA", worst: { MA: 6, ST: 3, AG: 3, PA: 6, AV: 8 } },
  { stat: "PA", worst: { MA: 6, ST: 4, AG: 3, PA: 0, AV: 9 } },
] as const)("a lasting injury cannot take $stat past its worst value", ({ stat, worst }) => {
  const stats: PlayerStats = { ...worst };
  expect(reduceCharacteristic(stats, stat)).toBe(false);
  expect(stats).toEqual(worst);
});
