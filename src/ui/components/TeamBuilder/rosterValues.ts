import type { Player, PlayerCareerStats } from "../../../types/Player";

const CAREER: [string, keyof PlayerCareerStats][] = [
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
