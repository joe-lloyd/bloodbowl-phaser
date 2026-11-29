import { SkillType } from "../../../types/Skills";
import { type SkillRule } from "../SkillRule";

export const DefensiveRule: SkillRule = {
  onCountAssists(ctx, self) {
    if (self.id === ctx.assister.id) return;
    if (ctx.negated) return;

    if (ctx.activeTeamId === null || ctx.activeTeamId === self.teamId) return;

    ctx.negated = true;
    ctx.triggers = ctx.triggers.filter(
      (trigger) =>
        trigger.playerId !== ctx.assister.id ||
        trigger.skill !== SkillType.GUARD
    );
    ctx.triggers.push({
      playerId: self.id,
      skill: SkillType.DEFENSIVE,
      effect: `Defensive: cancels ${ctx.assister.playerName}'s Guard`,
    });
  },
};
