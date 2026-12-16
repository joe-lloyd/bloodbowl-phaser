import { SkillType, hasSkill } from "../../../types/Skills";
import { type PushContext, type SkillRule } from "../SkillRule";
import { type ReactionDecisionAnswer } from "../../../types/decisions";

const followUpSettled = (ctx: PushContext): boolean =>
  ctx.refused ||
  ctx.forceFollowUp ||
  ctx.preventFollowUp ||
  hasSkill(ctx.attacker.skills, SkillType.FRENZY);

export const TauntRule: SkillRule = {
  async onPush(ctx, self) {
    if (self.id !== ctx.pushed.id || ctx.chainPush) return;
    if (followUpSettled(ctx) || !ctx.decisions) return;

    const answer = (await ctx.decisions.request({
      type: "reaction",
      playerId: self.id,
      chooserTeamId: self.teamId,
      skill: SkillType.TAUNT,
      opponentId: ctx.attacker.id,
      ...(ctx.knockDownDefender !== undefined && {
        afterPush: ctx.knockDownDefender ? "down" : "standing",
      }),
      prompt: `${self.playerName} taunts the blocker — force them to follow up?`,
    })) as ReactionDecisionAnswer;
    if (!answer.accept) return;

    ctx.forceFollowUp = true;
    ctx.triggers.push({
      playerId: self.id,
      skill: SkillType.TAUNT,
      effect: "Taunt: the blocker must follow up",
    });
  },
};
