import { useState } from "react";
import { origins, type Career } from "../../boundary/career";
import { readDirection } from "../../boundary/direction";
import { getSkill } from "../../types/Skills";
import { archetypes, freshCareer, renn } from "./archetypes";
import { heroLook } from "./hero";
import { recruit } from "./squad";
import { Backdrop } from "./Stage";

const genders = ["Male", "Female"] as const;
const target = (roll: number) => (roll > 0 ? String(roll) + "+" : "-");

function Sheet({ origin }: Pick<Career, "origin">) {
  const { roster, talent } = archetypes[origin];
  const { stats, skills } = recruit(roster);
  const line = [["MA", stats.MA], ["ST", stats.ST], ["AG", target(stats.AG)], ["PA", target(stats.PA)], ["AV", target(stats.AV)]];
  return <>
    <dl className="cw-stats">{line.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <ul className="cw-skills" aria-label="Skills">{[...skills, getSkill(talent)].map(skill =>
      <li key={skill.type} title={skill.description}>{skill.type}</li>)}</ul>
  </>;
}

export function Builder({ start, uid }: { start: (run: Career) => void; uid: string | null }) {
  const [custom] = useState(() => [1,2,3,4,5,6].some(i => readDirection(uid, i, "live")));
  const [linear, select] = useState(false);
  const [hero, setHero] = useState(renn);
  const { origin, gender, name, club } = hero;
  const { face } = heroLook(hero);
  return <div className="cw-builder">
    <Backdrop place={6} />
    <div className="cw-preview" aria-hidden="true">
      <img key={face} data-actor={face} alt="" src={"/career/actor" + String(face) + ".webp"} />
    </div>
    <form className="cw-box" onSubmit={event => {
      event.preventDefault();
      start({ ...freshCareer({ origin, gender, name: name.trim(), club: club.trim() }), ...(!linear && { week: { days: [] } }) });
    }}>
      <h1>The Eighth Shirt</h1>
      <p>Seven by Sunday · One last trial with the rent money.</p>
      <div className="cw-picks" role="group" aria-label="Choose your player">
        {origins.map(role => {
          const actor = heroLook({ origin: role, gender }).face;
          return <button type="button" key={role} aria-pressed={role === origin} onClick={() => { setHero({ ...hero, origin: role }); }}>
            <img alt="" data-actor={actor} src={"/career/actor" + String(actor) + ".webp"} />
            <span>{role}</span>
          </button>;
        })}
      </div>
      <div className="cw-row cw-choice">
        <h2 aria-live="polite">{archetypes[origin].title}</h2>
        <div className="cw-row" role="group" aria-label="Male or female">{genders.map(option =>
          <button type="button" key={option} aria-pressed={option === gender} onClick={() => { setHero({ ...hero, gender: option }); }}>{option}</button>)}</div>
      </div>
      <Sheet origin={origin} />
      <div className="cw-fields">
        <label>Player name<input maxLength={20} value={name} onChange={e => { setHero({ ...hero, name: e.target.value }); }} /></label>
        <label>Club name<input maxLength={26} value={club} onChange={e => { setHero({ ...hero, club: e.target.value }); }} /></label>
      </div>
      {custom && <p><label><input type="checkbox" checked={linear} onChange={e => { select(e.target.checked); }} /> Use my edited Act I scenes on the original route</label></p>}
      <button className="cw-primary" disabled={!name.trim() || !club.trim()}>Begin Act I →</button>
    </form>
  </div>;
}
