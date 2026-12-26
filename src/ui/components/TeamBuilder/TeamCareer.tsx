import { formerPlayers } from "../../../game/rules/departures";
import type { Team } from "../../../types/Team";
import { BloodBowlTable } from "../componentWarehouse/BloodBowlTable";
import { PlayedGames } from "../TeamManagement/PlayedGames";
import { FormerPlayers } from "./FormerPlayers";
import { PlayerName } from "./rosterParts";
import { CAREER, careerValues } from "./rosterValues";

export function TeamCareer({ team, onOpen }: { team: Team; onOpen: (playerId: string) => void }) {
  const games = team.playedGames ?? [];
  const former = formerPlayers(team);
  return (
    <>
      <BloodBowlTable
        title="Team record"
        className="mn-record"
        aside={`${String(team.wins)} wins · ${String(team.draws)} draws · ${String(team.losses)} losses`}
        headers={["Player", ...CAREER.map(([label]) => ({ label, className: "num" }))]}
      >
        {team.players.map((player) => (
          <tr key={player.id}>
            <td>#{player.number} <PlayerName player={player} onOpen={onOpen} /></td>
            {careerValues(player).map(([label, value]) => <td className="num" key={label}>{value}</td>)}
          </tr>
        ))}
      </BloodBowlTable>
      {games.length > 0 && <PlayedGames games={games} />}
      {former.length > 0 && <FormerPlayers team={team} former={former} />}
    </>
  );
}
