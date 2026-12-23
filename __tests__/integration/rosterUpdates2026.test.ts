import { describe, expect, it } from "vitest";
import { getRosterByRosterName } from "../../src/data/RosterTemplates";
import {
  dehydratePlayer,
  hydratePlayer,
} from "../../src/data/persistence/teamPersistence";
import { createPlayer, InjuryType, PositionKeyWord } from "../../src/types/Player";
import { createTeam, RosterName } from "../../src/types/Team";
import { SkillCategory, SkillType } from "../../src/types/Skills";
import { validateRosterLegality } from "../../src/game/rules/rosterLegality";
import { eligibleSkills } from "../../src/game/progression/progression";
import { fixtureValue } from "../../src/testing/fixtureValue";

function recruit(rosterName: RosterName, positionName: string) {
  const template = getRosterByRosterName(rosterName).playerTemplates.find(
    (candidate) => candidate.positionName === positionName
  );
  if (!template) throw new Error(`Missing recruit: ${positionName}`);
  return createPlayer(template, "test-team", 1);
}

describe("Third Season starter team rules", () => {
  it("recruits a Bretonnian Thrower with Pass, without a free Safe Pass skill", () => {
    const player = recruit(RosterName.BRETONIAN, "Bretonian Knight Thrower");
    expect(player.skills.map((skill) => skill.type)).toEqual([
      SkillType.DAUNTLESS,
      SkillType.NERVES_OF_STEEL,
      SkillType.PASS,
    ]);
    expect(
      eligibleSkills(player, fixtureValue(player.primary))
    ).toContain(SkillType.SAFE_PASS);
  });

  it("offers a Tomb Kings Thrower legal secondary skills without Mutations", () => {
    const player = recruit(RosterName.TOMB_KINGS, "Anointed Thrower");
    const choices = eligibleSkills(player, fixtureValue(player.secondary));
    expect(choices).toContain(SkillType.DODGE);
    expect(choices).not.toContain(SkillType.TWO_HEADS);
    expect(player.secondary).toEqual([
      SkillCategory.AGILITY,
      SkillCategory.DEVIOUS,
      SkillCategory.STRENGTH,
    ]);
  });
});

describe("Secret team recruits", () => {
  it.each([
    ["Air", ["Earth", "Water", "Fire"], SkillType.HAIL_MARY_PASS],
    ["Earth", ["Water", "Fire", "Air"], SkillType.STAND_FIRM],
    ["Fire", ["Earth", "Water", "Air"], SkillType.BREATHE_FIRE],
    ["Water", ["Earth", "Fire", "Air"], SkillType.FEND],
  ] as const)("fields %s as the linemen, two of each other element and one Incarnate", (own, others, skill) => {
    const name = `Elemental - ${own}` as const;
    const roster = getRosterByRosterName(name);
    expect(
      roster.playerTemplates.map(({ positionName, maxAllowed, keywords, cost }) => [
        positionName,
        maxAllowed,
        keywords.includes(PositionKeyWord.LINEMAN),
        cost,
      ])
    ).toEqual([
      [`${own} Elemental`, 16, true, 60_000],
      ...others.map((other) => [`${other} Elemental`, 2, false, 60_000]),
      [`Incarnate Elemental of ${own}`, 1, false, 170_000],
    ]);
    const incarnate = recruit(name, `Incarnate Elemental of ${own}`);
    expect(incarnate.skills.map(({ type }) => type)).toContain(skill);
  });

  it("recruits a Chaos Seesaw with 4+ passing for Chaos Imp", () => {
    const player = recruit("Chaos Imp", "Chaos Seesaw");
    expect(player.stats.PA).toBe(4);
  });
});

describe("High Elf recruits from saved teams", () => {
  it.each([
    ["High Elf Thrower", "Phoenix Warrior"],
    ["High Elf Catcher", "White Lion"],
    ["High Elf Blitzer", "Dragon Prince"],
  ])(
    "loads a saved %s as a %s without losing its career",
    (oldName, newName) => {
      const stored = dehydratePlayer(
        recruit(RosterName.HIGH_ELF, "High Elf Lineman")
      );
      stored.positionName = oldName;
      stored.spp = 12;
      stored.injuries = [InjuryType.STAT_DECREASE_MA];
      stored.characteristicAdvances = { AV: 1 };
      const warnings: string[] = [];
      const player = hydratePlayer({
        stored,
        teamId: "test-team",
        rosterName: RosterName.HIGH_ELF,
        warnings,
      });
      const fresh = recruit(RosterName.HIGH_ELF, newName);
      expect(player.positionName).toBe(newName);
      expect(player.stats).toEqual({
        ...fresh.stats,
        MA: fresh.stats.MA - 1,
        AV: 10,
      });
      expect(player.skills).toEqual(fresh.skills);
      expect(player.spp).toBe(12);
      expect(player.id).toBe(stored.id);
      expect(warnings).toEqual([]);
      expect(dehydratePlayer(player).positionName).toBe(newName);
    }
  );
});

describe("saved High Elf roster limits", () => {
  it("flags three migrated Catchers against the two-White-Lion limit", () => {
    const team = createTeam(
      "Old High Elves",
      RosterName.HIGH_ELF,
      { primary: 0, secondary: 0 },
      getRosterByRosterName(RosterName.HIGH_ELF).rerollCost
    );
    team.players = [1, 2, 3].map((number) => {
      const stored = dehydratePlayer(
        recruit(RosterName.HIGH_ELF, "High Elf Lineman")
      );
      stored.number = number;
      stored.positionName = "High Elf Catcher";
      return hydratePlayer({
        stored,
        teamId: team.id,
        rosterName: team.rosterName,
        warnings: [],
      });
    });
    const violations = validateRosterLegality(
      team,
      getRosterByRosterName(team.rosterName)
    );
    expect(
      violations.find((violation) => violation.rule === "positional-limit")
    ).toEqual({
      rule: "positional-limit",
      detail: "3 × White Lion (roster max 2)",
    });
    expect(team.players.map((player) => player.positionName)).toEqual([
      "White Lion",
      "White Lion",
      "White Lion",
    ]);
  });
});
