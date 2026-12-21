import { useState } from "react";
import type { ClubPlayer } from "../../../boundary/careerActTwo";
import { getSkill, type SkillType } from "../../../types/Skills";
import type { SkillOffer } from "./development";

interface Props {
  player: ClubPlayer;
  offer: SkillOffer;
  learn: (skill: SkillType) => void;
}

export function SkillChoice({ player, offer, learn }: Props) {
  const [skill, pick] = useState<SkillType>();
  return <section className="a2-skills" aria-label={"Skills for " + player.name}>
    <h2>{player.name} · {offer.cost} SPP</h2>
    <div className="a2-skill-list">
      {offer.skills.map(option => <button key={option} aria-pressed={option === skill} onClick={() => { pick(option); }}>{option}</button>)}
    </div>
    {skill && <p>{getSkill(skill).description}</p>}
    <button className="cw-primary" disabled={!skill} onClick={() => { if (skill) learn(skill); }}>
      {skill ? "Learn " + skill : "Choose a skill"}
    </button>
  </section>;
}
