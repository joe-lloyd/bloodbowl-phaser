import type { StudyJob } from "../catalogue-study/model";
import { labInventory } from "../policy-lab/teams";
import type { GameType } from "../../../src/game/variants/gameTypes";
import { gameTypeRules } from "../../../src/game/variants/gameTypeRules";
import type { Team } from "../../../src/types/Team";

export interface LabGame {
  job: StudyJob;
  teams: [Team, Team];
}

export function labGame(gameType: GameType, seed: number): LabGame {
  const variants = labInventory(gameType);
  const venues = gameTypeRules(gameType).venues;
  const mix = (salt: number) =>
    (Math.imul(seed ^ salt, 0x9e_37_79_b1) >>> 0) % variants.length;
  const a = mix(0x51_7c);
  const b = (a + 1 + (mix(0x2f_a3) % (variants.length - 1))) % variants.length;
  const teamAt = (i: number) => {
    const variant = variants[i];
    if (!variant) throw new RangeError(`No lab team ${String(i)}`);
    return structuredClone(variant.team);
  };
  const venue = venues[seed % venues.length] ?? venues[0];
  return {
    job: {
      id: `reply-${gameType}-${String(seed)}`,
      cohort: "hard",
      pair: `${String(a)}-${String(b)}`,
      seed,
      templates: [String(a), String(b)],
      coaches: ["hard", "hard"],
      ...(gameType !== "sevens" && { format: { gameType, venue } }),
    },
    teams: [teamAt(a), teamAt(b)],
  };
}
