import { type Player } from "../../../types/Player";
import { SkillType, hasSkill } from "../../../types/Skills";
import { type SkillRule } from "../SkillRule";

export const safePassHolds = (thrower: Player, roll: number): boolean =>
  hasSkill(thrower.skills, SkillType.SAFE_PASS) && roll === 1;

export const SafePassRule: SkillRule = {
  onPassResult(ctx, self) {
    if (self.id !== ctx.player.id) return;
    if (!ctx.fumbled || !safePassHolds(self, ctx.roll)) return;
    ctx.keepBall = true;
    ctx.triggers.push({
      playerId: self.id,
      skill: SkillType.SAFE_PASS,
      effect: "Safe Pass: fumble cancelled, ball held, activation ends",
    });
  },
};
