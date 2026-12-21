import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { applyAdvancement, eligibleSkills, nextAdvancementCosts } from "../../../game/progression/progression";
import type { SkillType } from "../../../types/Skills";
import { fielded } from "./teams";

export interface SkillOffer {
  cost: number;
  skills: SkillType[];
}

export function skillOffer(member: ClubPlayer): SkillOffer | undefined {
  if (member.cast !== undefined && !member.promoted) return;
  const player = fielded(member);
  const costs = nextAdvancementCosts(player);
  if (!costs || player.spp < costs.chosenPrimary) return;
  const skills = eligibleSkills(player, player.primary ?? []);
  return skills.length > 0 ? { cost: costs.chosenPrimary, skills } : undefined;
}

export function learn(two: ActTwo, id: string, skill: SkillType): ActTwo {
  const member = two.club.find(player => player.id === id);
  if (!member || !skillOffer(member)?.skills.includes(skill)) return two;
  const { spp } = applyAdvancement(fielded(member), { kind: "chosen-primary", skill });
  const learned = { ...member, spp, advancements: member.advancements + 1, skills: [...member.skills, skill] };
  return { ...two, club: two.club.map(player => player === member ? learned : player) };
}
