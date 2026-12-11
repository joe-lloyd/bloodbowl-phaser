import { SkillType } from "../../../types/Skills";
import { type SkillRule } from "../SkillRule";

export const D6_CAP = 6;

export const DauntlessRule: SkillRule = {
  onBlockDeclared(ctx, self) {
    if (self.id !== ctx.attacker.id || !ctx.dice) return;
    const attackerBaseST = self.stats.ST;
    const defenderBaseST = ctx.defender.stats.ST;
    if (defenderBaseST <= attackerBaseST) return;

    if (defenderBaseST >= D6_CAP) {
      ctx.triggers.push({
        playerId: self.id,
        skill: SkillType.DAUNTLESS,
        effect: `Dauntless: a D6 never goes above ${String(D6_CAP)}, so it cannot match Strength ${String(defenderBaseST)}`,
        outcome: "failed",
      });
      return;
    }

    const roll = ctx.dice.rollD6(`Dauntless (${self.playerName})`, self.teamId);
    if (!(roll + attackerBaseST > defenderBaseST)) {
      return;
    }

    ctx.attackerStrength += defenderBaseST - attackerBaseST;
    ctx.triggers.push({
      playerId: self.id,
      skill: SkillType.DAUNTLESS,
      effect: `Dauntless: matches Strength ${String(defenderBaseST)}`,
      outcome: "passed",
    });
  },
};
