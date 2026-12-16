import { SkillType } from "../../../types/Skills";
import { type SkillRule } from "../SkillRule";

export const FendRule: SkillRule = {
  async onPush(ctx, self) {
    if (self.id !== ctx.pushed.id || ctx.chainPush) return;
    if (ctx.blockerIgnoresReactions || ctx.refused) return;
    if (ctx.preventFollowUp || ctx.forceFollowUp) return;
    if (!ctx.decisions) return;

    const answer = await ctx.decisions.request({
      type: "reaction",
      playerId: self.id,
      chooserTeamId: self.teamId,
      skill: SkillType.FEND,
      opponentId: ctx.attacker.id,
      prompt: `${self.playerName} is being pushed back — use Fend to stop the blocker following up?`,
    });
    if (!("accept" in answer) || !answer.accept) return;

    ctx.preventFollowUp = true;
    ctx.triggers.push({
      playerId: self.id,
      skill: SkillType.FEND,
      effect: "Fend: the blocker may not follow up",
      outcome: "used",
    });
  },
};
