import { useId, useState } from "react";
import { hireRefusal, positionAllowance } from "../../../game/rules/teamPricing";
import type { Team, TeamRoster } from "../../../types/Team";
import type { PlayerTemplate } from "../../../types/Player";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { HudButton } from "../componentWarehouse/HudKit";
import { BloodBowlTable } from "../componentWarehouse/BloodBowlTable";
import { formatGold } from "../TeamManagement/TeamStatsOverview";
import { SkillList, StatBoxes } from "./playerCard";
import "./hires.css";

interface Props {
  team: Team;
  roster: TeamRoster;
  onHirePlayer: (positionName: string) => void;
}

function HireRow({ team, template, onHirePlayer }: Omit<Props, "roster"> & { template: PlayerTemplate }) {
  const [expanded, setExpanded] = useState(false);
  const infoId = useId();
  const { max, hired } = positionAllowance(team, template);
  const limit = hireRefusal(team, template);
  const gap = template.cost - team.treasury;
  const shortfall = gap > 0 ? `${formatGold(gap)} short` : undefined;
  const refusal = limit ? "At limit" : shortfall;

  return (
    <>
      <tr data-testid="hire-card">
        <td>
          <button
            type="button"
            className="mn-hire-name"
            aria-expanded={expanded}
            aria-controls={infoId}
            onClick={() => { setExpanded(!expanded); }}
          >
            <PlayerPortrait rosterName={team.rosterName} positionName={template.positionName} colors={team.colors} size={38} />
            <span>{template.positionName}</span>
            <span aria-hidden>{expanded ? "▴" : "▾"}</span>
          </button>
        </td>
        <td data-testid="hire-allowance">{hired} / {max}</td>
        <td>{formatGold(template.cost)}</td>
        <td>
          <HudButton
            size="sm"
            variant="primary"
            disabled={refusal !== undefined}
            aria-label="HIRE"
            aria-description={limit ?? shortfall}
            title={limit}
            onClick={() => { onHirePlayer(template.positionName); }}
          >
            {refusal ?? "HIRE"}
          </HudButton>
        </td>
      </tr>
      <tr hidden={!expanded} id={infoId}>
        <td colSpan={4}>
          <div className="mn-hire-info">
            {limit && <p>{limit}</p>}
            <StatBoxes stats={template.stats} />
            <SkillList skills={template.skills} />
          </div>
        </td>
      </tr>
    </>
  );
}

export function AvailableHires({ team, roster, onHirePlayer }: Props) {
  return (
    <BloodBowlTable
      title="Available hires"
      className="mn-hires"
      headers={["Position", "Signed", "Cost", ""]}
    >
      {roster.playerTemplates.map((template) => (
        <HireRow key={template.positionName} team={team} template={template} onHirePlayer={onHirePlayer} />
      ))}
    </BloodBowlTable>
  );
}
