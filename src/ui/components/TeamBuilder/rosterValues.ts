import type { Player, PlayerAdvancement, PlayerCareerStats } from "../../../types/Player";
import type { Skill } from "../../../types/Skills";

export const CAREER: readonly (readonly [string, keyof PlayerCareerStats])[] = [
  ["GP", "matches"],
  ["TD", "touchdowns"],
  ["CMP", "completions"],
  ["CAS", "casualties"],
  ["Kills", "kills"],
  ["MVP", "mvps"],
];

export function careerValues(player: Player): [string, number][] {
  return CAREER.map(([label, key]) => [label, player.careerStats?.[key] ?? 0]);
}

export interface SkillOrigins {
  learned: PlayerAdvancement[];
  starting: Skill[];
  gained: Skill[];
}

export function skillOrigins(player: Player): SkillOrigins {
  const learned = (player.advancements ?? []).filter((entry) => entry.type !== "characteristic");
  const starting = player.skills.filter((skill) => learned.every((entry) => entry.name !== skill.type));
  const gained = player.skills.filter((skill) => !starting.includes(skill));
  return { learned, starting, gained };
}
