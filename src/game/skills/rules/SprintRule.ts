import { SkillType } from "../../../types/Skills";
import { type SkillRule } from "../SkillRule";

export const SprintRule: SkillRule = {
  onRushDeclared(ctx, self) {
    if (self.id !== ctx.player.id || ctx.rush <= 2) return;
    ctx.triggers.push({
      playerId: self.id,
      skill: SkillType.SPRINT,
      effect: "Sprint: a third Rush",
    });
  },
};
