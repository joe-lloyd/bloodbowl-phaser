import { describe, expect, it } from "vitest";
import { SKILL_PLANS } from "../../src/simulation/ai/skillActivations";
import {
  BLOCK_REPLACEMENT_DEFINITIONS,
  BLOCK_REPLACEMENTS,
} from "../../src/types/BlockReplacement";
import { SkillType } from "../../src/types/Skills";
import { SKILL_USE } from "../../training/catalogue/skillUse";

const PLANNED_SKILL: Readonly<Record<string, SkillType | null>> = {
  secureBall: null,
  gaze: SkillType.HYPNOTIC_GAZE,
  multipleBlock: SkillType.MULTIPLE_BLOCK,
  throwTeamMate: SkillType.THROW_TEAM_MATE,
  ballAndChain: SkillType.BALL_AND_CHAIN,
  throwBomb: SkillType.BOMBARDIER,
  ...Object.fromEntries(
    BLOCK_REPLACEMENTS.map((replacement) => [
      replacement,
      BLOCK_REPLACEMENT_DEFINITIONS[replacement].skill,
    ])
  ),
};

describe("the training ground's skill badges", () => {
  it("knows the skill behind every action the planner has a plan for", () => {
    expect(Object.keys(SKILL_PLANS).sort()).toEqual(
      Object.keys(PLANNED_SKILL).sort()
    );
  });

  it("marks every skill the planner plans as chosen", () => {
    const badges = Object.values(PLANNED_SKILL)
      .filter((skill) => skill !== null)
      .map((skill) => `${skill}: ${SKILL_USE[skill].use}`);

    expect(badges.sort()).toEqual([
      "Ball & Chain: chooses",
      "Bombardier: chooses",
      "Breathe Fire: chooses",
      "Chainsaw: chooses",
      "Hypnotic Gaze: chooses",
      "Monstrous Mouth: chooses",
      "Multiple Block: chooses",
      "Projectile Vomit: chooses",
      "Stab: chooses",
      "Throw Team-mate: chooses",
    ]);
  });
});
