import { describe, expect, it } from "vitest";
import { createPlayer } from "../../types/Player";
import { SkillCategory, SkillType, getSkill } from "../../types/Skills";
import { fixtureValue } from "../../testing/fixtureValue";
import { getRosterByRosterName } from "../../data/RosterTemplates";
import { RosterName } from "../../types/Team";
import {
  rollPendingCharacteristic,
  rollPendingRandomPrimary,
  rollRandomPrimaryCandidates,
  savedRollStands,
} from "./progression";

function devious(skills: readonly SkillType[]) {
  const template = fixtureValue(
    getRosterByRosterName(RosterName.HUMAN).playerTemplates[0]
  );
  const player = createPlayer(template, "team", 1);
  player.primary = [SkillCategory.DEVIOUS];
  player.skills = skills.map((skill) => getSkill(skill));
  return player;
}

function dice(...rolls: number[]) {
  return { rollDie: () => fixtureValue(rolls.shift()) };
}

const VIOLENT_INNOVATOR = [6, 6] as const;
const DIRTY_PLAYER = [1, 1] as const;
const EYE_GOUGE = [1, 2] as const;

describe("rolling a random skill", () => {
  it("re-rolls Violent Innovator without a Special Action trait", () => {
    const rolled = rollRandomPrimaryCandidates(
      devious([]),
      SkillCategory.DEVIOUS,
      dice(...VIOLENT_INNOVATOR, ...DIRTY_PLAYER, ...EYE_GOUGE)
    );
    expect(rolled.map((r) => r.skill)).toEqual(["Dirty Player", "Eye Gouge"]);
  });

  it("keeps Violent Innovator for a player with Stab", () => {
    const rolled = rollRandomPrimaryCandidates(
      devious([SkillType.STAB]),
      SkillCategory.DEVIOUS,
      dice(...VIOLENT_INNOVATOR, ...DIRTY_PLAYER)
    );
    expect(rolled.map((r) => r.skill)).toEqual([
      "Violent Innovator",
      "Dirty Player",
    ]);
  });

  it("re-rolls a skill the player has", () => {
    const rolled = rollRandomPrimaryCandidates(
      devious([SkillType.DIRTY_PLAYER]),
      SkillCategory.DEVIOUS,
      dice(...EYE_GOUGE, ...DIRTY_PLAYER, ...EYE_GOUGE)
    );
    expect(rolled.map((r) => r.skill)).toEqual(["Eye Gouge", "Eye Gouge"]);
  });

  it("keeps the same valid skill rolled twice", () => {
    const rolled = rollRandomPrimaryCandidates(
      devious([]),
      SkillCategory.DEVIOUS,
      dice(...DIRTY_PLAYER, ...DIRTY_PLAYER)
    );
    expect(rolled.map((r) => r.skill)).toEqual([
      "Dirty Player",
      "Dirty Player",
    ]);
  });

  it("drops a saved roll that holds a skill the player may not take", () => {
    const candidate = (skill: SkillType) => ({
      skill,
      firstD6: 6,
      secondD6: 6,
    });
    const saved = {
      kind: "random-primary" as const,
      category: SkillCategory.DEVIOUS,
      candidates: [
        candidate(SkillType.VIOLENT_INNOVATOR),
        candidate(SkillType.EYE_GOUGE),
      ] satisfies [unknown, unknown],
    };
    expect(savedRollStands(devious([]), saved)).toBe(false);
    expect(savedRollStands(devious([SkillType.STAB]), saved)).toBe(true);
  });
});

describe("paying for a roll", () => {
  const rolls = {
    skill: { spp: 3, roll: (player: ReturnType<typeof devious>) => rollPendingRandomPrimary(player, SkillCategory.DEVIOUS, dice(...DIRTY_PLAYER, ...EYE_GOUGE)) },
    characteristic: { spp: 14, roll: (player: ReturnType<typeof devious>) => rollPendingCharacteristic(player, dice(5)) },
  };

  it.each(["skill", "characteristic"] as const)("needs exactly the price of a random %s, once, from a player who is no Legend yet", (kind) => {
    const { spp, roll } = rolls[kind];
    const player = devious([]);
    player.spp = spp - 1;
    expect(() => roll(player)).toThrow(/Not enough SPP/);
    player.spp = spp;
    const saved = roll(player);
    expect(player.pendingAdvancementRoll).toEqual(saved);
    expect(() => roll(player)).toThrow(/saved roll first/);
    const legend = devious([]);
    legend.spp = 200;
    legend.advancements = Array.from({ length: 6 }, (_, index) => ({ id: `adv-${String(index)}`, type: "primary-skill", name: "Block", sppCost: 0, valueIncrease: 0 }));
    expect(() => roll(legend)).toThrow(/Legend/);
  });

  it("rolls only in a category that is Primary for the player", () => {
    const player = devious([]);
    player.spp = 3;
    expect(() => rollPendingRandomPrimary(player, SkillCategory.AGILITY, dice(1, 1, 1, 2))).toThrow(/not Primary/);
    expect(player).not.toHaveProperty("pendingAdvancementRoll");
  });
});
