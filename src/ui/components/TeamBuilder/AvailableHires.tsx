import { hireRefusal, positionAllowance } from "../../../game/rules/teamPricing";
import type { Team, TeamRoster } from "../../../types/Team";
import type { PlayerTemplate } from "../../../types/Player";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { HudButton } from "../componentWarehouse/HudKit";
import { BloodBowlTable } from "../componentWarehouse/BloodBowlTable";
import { formatGold } from "../TeamManagement/TeamStatsOverview";
import { SkillList } from "./playerCard";
import { STAT_HEADERS, STAT_LABELS, statValues } from "./statHeaders";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import "./hires.css";

interface Props {
  team: Team;
  roster: TeamRoster;
  onHirePlayer: (positionName: string) => void;
}

type HireProps = Omit<Props, "roster"> & { template: PlayerTemplate };

const WIDE_HEADERS = [
  { label: "Position", width: "34%" },
  ...STAT_HEADERS,
  { label: "Signed", className: "num" },
  { label: "Cost", className: "num" },
  { label: "", width: "100px" },
];

const PHONE_HEADERS = ["Position", "Signed", "Cost", ""];

function HireButton({ team, template, onHirePlayer }: HireProps) {
  const limit = hireRefusal(team, template);
  const gap = template.cost - team.treasury;
  const shortfall = gap > 0 ? `${formatGold(gap)} short` : undefined;
  const refusal = limit ? "At limit" : shortfall;
  return (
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
  );
}

function Allowance({ team, template }: Omit<HireProps, "onHirePlayer">) {
  const { max, hired } = positionAllowance(team, template);
  return <td className="num" data-testid="hire-allowance">{hired} / {max}</td>;
}

function WideRow(props: HireProps) {
  const { team, template } = props;
  return (
    <tr data-testid="hire-card">
      <td>
        <div className="mn-hire-name">
          <PlayerPortrait rosterName={team.rosterName} positionName={template.positionName} colors={team.colors} size={64} />
          <div className="grid min-w-0 gap-1">
            <strong>{template.positionName}</strong>
            {template.skills.length > 0 && <SkillList skills={template.skills} />}
          </div>
        </div>
      </td>
      {statValues(template.stats).map((value, index) => (
        <td key={STAT_LABELS[index]} className="num mn-stat">{value}</td>
      ))}
      <Allowance team={team} template={template} />
      <td className="num mn-hire-cost">{formatGold(template.cost)}</td>
      <td><HireButton {...props} /></td>
    </tr>
  );
}

function PhoneRows(props: HireProps) {
  const { team, template } = props;
  return (
    <>
      <tr data-testid="hire-card" className="mn-hire-head">
        <td>
          <div className="mn-hire-name">
            <PlayerPortrait rosterName={team.rosterName} positionName={template.positionName} colors={team.colors} size={38} />
            <strong>{template.positionName}</strong>
          </div>
        </td>
        <Allowance team={team} template={template} />
        <td className="num">{formatGold(template.cost)}</td>
        <td><HireButton {...props} /></td>
      </tr>
      <tr>
        <td colSpan={PHONE_HEADERS.length}>
          <div className="mn-hire-info">
            <div className="mn-roster-attributes">
              {statValues(template.stats).map((value, index) => (
                <span key={STAT_LABELS[index]}>{STAT_LABELS[index]} <b>{value}</b></span>
              ))}
            </div>
            {template.skills.length > 0 && <SkillList skills={template.skills} />}
          </div>
        </td>
      </tr>
    </>
  );
}

export function AvailableHires({ team, roster, onHirePlayer }: Props) {
  const compact = useMediaQuery("(max-width: 639px), (min-width: 1120px)");
  const Row = compact ? PhoneRows : WideRow;
  return (
    <BloodBowlTable
      title="Available hires"
      className={compact ? "mn-hires" : "mn-hires mn-hires-wide"}
      headers={compact ? PHONE_HEADERS : WIDE_HEADERS}
    >
      {roster.playerTemplates.map((template) => (
        <Row key={template.positionName} team={team} template={template} onHirePlayer={onHirePlayer} />
      ))}
    </BloodBowlTable>
  );
}
