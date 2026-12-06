import { describe, it, expect } from "vitest";
import {
  isInsignificant,
  countInsignificant,
  insignificantLimitOk,
  validateInsignificant,
} from "../../../src/game/rules/insignificant";
import { type Player, PlayerStatus } from "../../../src/types/Player";
import { SkillType, getSkill } from "../../../src/types/Skills";

const P = (insignificant: boolean, id = "p"): Player =>
  ({
    id,
    teamId: "team1",
    playerName: id,
    status: PlayerStatus.ACTIVE,
    hasActed: false,
    skills: insignificant ? [getSkill(SkillType.INSIGNIFICANT)] : [],
    stats: { MA: 6, ST: 3, AG: 3, PA: 3, AV: 8 },
  }) as Player;

const list = (insig: number, sig: number): Player[] => [
  ...Array.from({ length: insig }, (_, i) => P(true, `insig${String(i)}`)),
  ...Array.from({ length: sig }, (_, i) => P(false, `sig${String(i)}`)),
];

describe("Insignificant draft-list limit", () => {
  it("detects the trait on a player", () => {
    expect(isInsignificant(P(true))).toBe(true);
    expect(isInsignificant(P(false))).toBe(false);
  });

  it("counts the players carrying the trait", () => {
    expect(countInsignificant(list(3, 4))).toBe(3);
    expect(countInsignificant(list(0, 5))).toBe(0);
  });

  it.each([
    { insignificant: 3, others: 4 },
    { insignificant: 4, others: 4 },
    { insignificant: 0, others: 0 },
  ])("allows $insignificant Insignificant players against $others others", ({ insignificant, others }) => {
    expect(insignificantLimitOk(list(insignificant, others))).toBe(true);
    expect(validateInsignificant(list(insignificant, others))).toBeNull();
  });

  it.each([
    { insignificant: 5, others: 4 },
    { insignificant: 7, others: 0 },
  ])("rejects $insignificant Insignificant players against $others others", ({ insignificant, others }) => {
    expect(insignificantLimitOk(list(insignificant, others))).toBe(false);
    expect(validateInsignificant(list(insignificant, others))).toContain("Insignificant");
  });
});
