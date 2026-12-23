import type { Career } from "../../boundary/career";
import { SkillType as S } from "../../types/Skills";
import { RosterName as R } from "../../types/Team";

interface Archetype {
  title: string;
  roster: R;
  talent: Career["talent"];
}

export const archetypes: Record<Career["origin"], Archetype> = {
  Human: { title: "All-rounder", roster: R.HUMAN, talent: S.SURE_HANDS },
  Orc: { title: "Bruiser", roster: R.ORC, talent: S.BLOCK },
  Elf: { title: "Playmaker", roster: R.ELVEN_UNION, talent: S.SURE_HANDS },
  "Chaos cultist": { title: "Brawler", roster: R.CHAOS_CHOSEN, talent: S.BLOCK },
  Necromancer: { title: "Survivor", roster: R.NECROMANTIC_HORROR, talent: S.BLOCK },
  Skaven: { title: "Sprinter", roster: R.SKAVEN, talent: S.DODGE },
  Goblin: { title: "Pest", roster: R.GOBLIN, talent: S.SURE_HANDS },
  "Wood Elf": { title: "Acrobat", roster: R.WOOD_ELF, talent: S.DODGE },
};

type Hero = Pick<Career, "origin" | "gender" | "name" | "club">;

export function freshCareer(hero: Hero): Career {
  const { roster, talent } = archetypes[hero.origin];
  return { ...hero, talent, crew: roster, results: [] };
}

export const renn = freshCareer({ origin: "Human", gender: "Male", name: "Renn", club: "Low Ward Rags" });
