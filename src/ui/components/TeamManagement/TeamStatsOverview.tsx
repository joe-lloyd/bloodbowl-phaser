import { type Team, calculateTeamValue } from "../../../types/Team";
import { draftListPlayers, rosterSizeLimit } from "../../../game/rules/teamPricing";

export function formatGold(amount: number): string {
  return `${(amount / 1000).toFixed(0)}k`;
}

export function numToHex(num: number): string {
  return "#" + num.toString(16).padStart(6, "0");
}

export function TeamStatsOverview({ team }: { team: Team }) {
  return (
    <dl className="mn-team-totals" aria-label="Team totals" aria-live="polite">
      <div>
        <dt>Players</dt>
        <dd>{draftListPlayers(team).length} / {rosterSizeLimit(team)}</dd>
      </div>
      <div>
        <dt>Treasury</dt>
        <dd>{formatGold(team.treasury)}</dd>
      </div>
      <div>
        <dt>{team.club ? "Club value" : "Team value"}</dt>
        <dd>{formatGold(calculateTeamValue(team))}</dd>
      </div>
    </dl>
  );
}
