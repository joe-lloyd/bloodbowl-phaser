import { type Player } from "../../../types/Player";
import { SkillType } from "../../../types/Skills";
import { type SkillRule } from "../SkillRule";

export const dauntlessNeeded = (attacker: Player, defender: Player): boolean =>
  defender.stats.ST > attacker.stats.ST;

export const dauntlessMatches = (
  roll: number,
  attacker: Player,
  defender: Player
): boolean => roll + attacker.stats.ST > defender.stats.ST;

export const DauntlessRule: SkillRule = {
  onBlockDeclared(ctx, self) {
    if (self.id !== ctx.attacker.id || !ctx.dice) return;
    if (!dauntlessNeeded(self, ctx.defender)) return;

    const roll = ctx.dice.rollD6(`Dauntless (${self.playerName})`, self.teamId);
    if (!dauntlessMatches(roll, self, ctx.defender)) return;

    const defenderBaseST = ctx.defender.stats.ST;
    ctx.attackerStrength += defenderBaseST - self.stats.ST;
    ctx.triggers.push({
      playerId: self.id,
      skill: SkillType.DAUNTLESS,
      effect: `Dauntless: matches Strength ${String(defenderBaseST)}`,
    });
  },
};
