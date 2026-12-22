import type { ClubPlayer } from "../../src/boundary/careerActTwo";
import { RosterName } from "../../src/types/Team";

export function clubPlayer(number: number, extra: Partial<ClubPlayer> = {}): ClubPlayer {
  return {
    id: "p" + String(number), name: "Player " + String(number), number, roster: RosterName.HUMAN, position: "Human Lineman",
    spp: 0, advancements: 0, skills: [], promoted: false, out: 0, ...extra,
  };
}
