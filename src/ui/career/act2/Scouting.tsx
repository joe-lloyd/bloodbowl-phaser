import { useState } from "react";
import type { ActTwo } from "../../../boundary/careerActTwo";
import type { Team } from "../../../types/Team";
import { holders } from "./quirks";
import { comingFixture } from "./script";
import { opponentTeam } from "./teams";

function roster(team: Team) {
  const counts = new Map<string, number>();
  for (const { positionName } of team.players) counts.set(positionName, (counts.get(positionName) ?? 0) + 1);
  return [...counts].map(([position, count]) => String(count) + " × " + position).join(" · ");
}

function LineUp({ team }: { team: Team }) {
  return <ol className="a2-lineup">{team.players.map(player => <li key={player.id}>
    <b>#{player.number} {player.positionName}</b>
    <span>{player.skills.map(skill => skill.type).join(", ")}</span>
  </li>)}</ol>;
}

export function Scouting({ two }: { two: ActTwo }) {
  const [team] = useState(() => {
    const fixture = comingFixture(two);
    return fixture && opponentTeam(fixture);
  });
  if (!team) return null;
  const guide = holders(two, "ward")[0];
  return <section className="a2-scout" aria-label="Scouting report">
    <h2>{team.name} · {team.rerolls} {team.rerolls === 1 ? "re-roll" : "re-rolls"}</h2>
    {guide ? <><p>{guide.name} knows the ward. This is their line-up.</p><LineUp team={team} /></> : <p>{roster(team)}</p>}
  </section>;
}
