import { useState } from "react";
import type { CompetitionDoc } from "../../../competition/types";
import { coachLabel } from "./labels";
import { HudButton, Panel, Section } from "../componentWarehouse/HudKit";

const COLUMNS = ["P", "W", "D", "L", "For", "Against", "+/-", "Pts"];

export function StandingsTable({
  competition,
  compact = false,
}: {
  competition: CompetitionDoc;
  compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const detail = !compact || expanded;
  const toggle = compact && (
    <HudButton size="sm" variant="ghost" aria-expanded={expanded} onClick={() => { setExpanded(!expanded); }}>
      {expanded ? "Compact" : "Full table"}
    </HudButton>
  );
  const entrant = (id: string) =>
    competition.entrants.find((candidate) => candidate.id === id);
  const table = (
    <table className="hud-table" aria-label="Standings">
      <thead>
        <tr>
          <th aria-label="Team">Team{toggle}</th>
          {detail && <th>Coach</th>}
          {(detail ? COLUMNS : ["P", "W", "D", "L", "Diff", "Pts"]).map((heading) => (
            <th key={heading} className="num">
              {heading}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {competition.standings.map((standing) => (
          <tr key={standing.entrantId}>
            <td className="font-bold">{entrant(standing.entrantId)?.name}</td>
            {detail && <td className="text-hud-dim">{coachLabel(entrant(standing.entrantId))}</td>}
            <td className="num">{standing.played}</td>
            <td className="num">{standing.wins}</td>
            <td className="num">{standing.draws}</td>
            <td className="num">{standing.losses}</td>
            {detail && <td className="num">{standing.scoreFor}</td>}
            {detail && <td className="num">{standing.scoreAgainst}</td>}
            <td className="num">{standing.scoreDifference > 0 && "+"}{standing.scoreDifference}</td>
            <td className="num font-bold text-hud-gold">{standing.points}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return compact ? (
    <Panel as="section" className="mn-standings">
      <div className="overflow-x-auto">{table}</div>
    </Panel>
  ) : (
    <Section title="Standings" bodyClassName="overflow-x-auto p-0">{table}</Section>
  );
}
