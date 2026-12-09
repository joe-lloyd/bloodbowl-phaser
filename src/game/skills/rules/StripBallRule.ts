import { SkillType } from "../../../types/Skills";
import { type SkillRule } from "../SkillRule";
import { hasSkillInEffect } from "../skillInEffect";

const SAFE_FROM_STRIP_BALL = [SkillType.SURE_HANDS, SkillType.MONSTROUS_MOUTH] as const;

export const StripBallRule: SkillRule = {
  onPush(ctx, self) {
    if (self.id !== ctx.attacker.id || !ctx.pushedHasBall) return;
    const guard = SAFE_FROM_STRIP_BALL.find((skill) => hasSkillInEffect(ctx.pushed, skill));
    if (guard) {
      ctx.triggers.push({
        playerId: ctx.pushed.id,
        skill: guard,
        effect: `${guard}: Strip Ball cannot be used against this player`,
        outcome: "used",
      });
      return;
    }
    ctx.stripBall = true;
    ctx.triggers.push({
      playerId: self.id,
      skill: SkillType.STRIP_BALL,
      effect: "Strip Ball: the carrier drops the ball where pushed",
      outcome: "used",
    });
  },
};
