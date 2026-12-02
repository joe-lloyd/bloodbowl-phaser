import { SkillType } from "../../../types/Skills";
import { type SkillRule } from "../SkillRule";

export const HORNS_BLITZ_STRENGTH = 1;

export const HornsRule: SkillRule = {
  onBlockDeclared(ctx, self) {
    if (self.id !== ctx.attacker.id || !ctx.isBlitz) return;
    ctx.attackerStrength += HORNS_BLITZ_STRENGTH;
    ctx.triggers.push({
      playerId: self.id,
      skill: SkillType.HORNS,
      effect: "Horns: +1 Strength on the Blitz block",
    });
  },
};
