import { SKILL_DEFINITIONS, SkillType } from "../../types/Skills";
import { type Player, PlayerCondition, PlayerStatus, hasCondition } from "../../types/Player";

const IN_EFFECT_WHILE_DOWN = new Set<SkillType>([SkillType.MIGHTY_BLOW, SkillType.LETHAL_FLIGHT]);

const ALWAYS_IN_EFFECT = new Set<SkillType>([SkillType.CHAINSAW]);

export function skillInEffect(player: Player, type: SkillType): boolean {
  if (SKILL_DEFINITIONS[type].usage === "passive") return true;
  if (ALWAYS_IN_EFFECT.has(type)) return true;
  if (hasCondition(player, PlayerCondition.DISTRACTED)) return false;
  return player.status === PlayerStatus.ACTIVE || IN_EFFECT_WHILE_DOWN.has(type);
}

export function hasSkillInEffect(player: Player, type: SkillType): boolean {
  return player.skills.some((skill) => skill.type === type) && skillInEffect(player, type);
}
