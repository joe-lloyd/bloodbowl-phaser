import { type Team, calculateTeamValue } from "../../../types/Team";
import { Stat } from "../componentWarehouse/HudKit";

export function formatGold(amount: number): string {
  return `${(amount / 1000).toFixed(0)}k`;
}

export function numToHex(num: number): string {
  return "#" + num.toString(16).padStart(6, "0");
}

export function TeamStatsOverview({ team }: { team: Team }) {
  const squads = team.club !== undefined;
  return (
    <div className={squads ? "grid grid-cols-2 gap-2" : "grid grid-cols-4 gap-2"}>
      {!squads && (
        <Stat
          label="Team Value"
          value={formatGold(calculateTeamValue(team))}
          tone="gold"
        />
      )}
      <Stat label="Treasury" value={formatGold(team.treasury)} />
      {!squads && (
        <Stat label="Roster" value={`${String(team.players.length)}/11`} />
      )}
      <Stat
        label="Record"
        value={`${String(team.wins)}-${String(team.draws)}-${String(team.losses)}`}
      />
    </div>
  );
}
