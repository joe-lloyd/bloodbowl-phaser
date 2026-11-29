import { type Player } from "../../../types/Player";
import { SkillType, hasSkill } from "../../../types/Skills";
import { type SkillRule } from "../SkillRule";

export function breakTackleBonus(player: Player): number {
  if (!hasSkill(player.skills, SkillType.BREAK_TACKLE)) return 0;
  if (player.stats.ST >= 5) return 3;
  return player.stats.ST === 4 ? 1 : 0;
}

export const BreakTackleRule: SkillRule = {
  onDodgeDeclared(ctx, self) {
    if (self.id !== ctx.player.id) return;
    const bonus = breakTackleBonus(self);
    if (bonus === 0) return;
    if (!ctx.arbiter?.onceAvailable(self, SkillType.BREAK_TACKLE)) return;

    ctx.arbiter.consumeOnce(self, SkillType.BREAK_TACKLE);
    ctx.modifiers += bonus;
    ctx.triggers.push({
      playerId: self.id,
      skill: SkillType.BREAK_TACKLE,
      effect: `Break Tackle: +${String(bonus)} to the dodge (ST ${String(self.stats.ST)})`,
    });
  },
};
