import { formerPlayers } from "../../../game/rules/departures";
import type { Team } from "../../../types/Team";
import { EmptyState, Section } from "../componentWarehouse/HudKit";
import { PlayedGames } from "../TeamManagement/PlayedGames";
import { FormerPlayers } from "./FormerPlayers";
import { CareerLine } from "./playerCard";
import { careerValues } from "./rosterValues";

export function TeamCareer({ team }: { team: Team }) {
  const games = team.playedGames ?? [];
  const former = formerPlayers(team);
  return (
    <>
      <Section title="Team record" aside={`${String(team.wins)} wins · ${String(team.draws)} draws · ${String(team.losses)} losses`}>
        <ul className="divide-y divide-white/10">
          {team.players.map((player) => (
            <li key={player.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <strong>#{player.number} {player.playerName}</strong>
              <CareerLine numbers={careerValues(player)} />
            </li>
          ))}
        </ul>
        {team.players.length === 0 && <p>No players on the roster.</p>}
      </Section>
      {games.length === 0
        ? <EmptyState title="No matches recorded" />
        : <PlayedGames games={games} />}
      {former.length > 0 && <FormerPlayers team={team} former={former} />}
    </>
  );
}
