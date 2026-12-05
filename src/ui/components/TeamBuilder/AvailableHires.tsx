import { STAT_HEADERS, statValues } from "./statHeaders";
import { type TeamColors, type TeamRoster } from "../../../types/Team";
import { type PlayerStats, type PlayerTemplate } from "../../../types/Player";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { HudButton } from "../componentWarehouse/HudKit";
import { BloodBowlTable } from "../componentWarehouse/BloodBowlTable";
import type { PositionAllowance } from "../../../game/rules/teamPricing";
import { formatGold } from "../TeamManagement/TeamStatsOverview";
import { HireCards, type HireRow } from "./HireCards";
import { SkillList } from "./playerCard";
import { usePhoneCards } from "./usePhoneCards";

interface AvailableHiresProps {
  roster: TeamRoster;

  colors?: TeamColors;
  treasury: number;
  onHirePlayer: (positionName: string) => void;

  hireRefusal?: (template: PlayerTemplate) => string | undefined;

  allowance?: (template: PlayerTemplate) => PositionAllowance;
}

function hireRows({ roster, treasury, hireRefusal, allowance }: AvailableHiresProps): HireRow[] {
  return roster.playerTemplates.map((template) => ({
    template,
    refusal:
      hireRefusal?.(template) ??
      (treasury < template.cost ? "Not enough gold in the treasury." : undefined),
    allowance: allowance?.(template) ?? { hired: 0, max: template.maxAllowed ?? 0 },
  }));
}

function HireTableRow({ row, roster, colors, onHirePlayer }: { row: HireRow; roster: TeamRoster; colors: TeamColors; onHirePlayer: (positionName: string) => void }) {
  const { template, refusal } = row;
  return (
    <tr>
      <td>
        <span className="flex items-center gap-3 font-hud-label text-hud-base font-bold uppercase tracking-[0.03em]">
          <PlayerPortrait rosterName={roster.rosterName} positionName={template.positionName} colors={colors} size={44} />
          {template.positionName}
        </span>
      </td>
      <StatCells stats={template.stats} />
      <td>
        <SkillList skills={template.skills} />
      </td>
      <AllowedCell allowance={row.allowance} />
      <td className="num font-hud-label text-hud-base font-bold text-hud-gold">{formatGold(template.cost)}</td>
      <td className="text-right">
        <HudButton
          size="sm"
          variant="secondary"
          block
          onClick={() => {
            onHirePlayer(template.positionName);
          }}
          disabled={refusal !== undefined}
          title={refusal}
        >
          HIRE
        </HudButton>
      </td>
    </tr>
  );
}

export function AvailableHires(props: AvailableHiresProps) {
  const cards = usePhoneCards();
  const { roster, treasury, onHirePlayer } = props;
  const colors = props.colors ?? { primary: 0x8e1b1b, secondary: 0xffffff };
  const rows = hireRows(props);
  const aside = `Treasury ${formatGold(treasury)}`;
  if (cards) return <HireCards rows={rows} roster={roster} colors={colors} aside={aside} onHirePlayer={onHirePlayer} />;
  return (
    <BloodBowlTable
      title="AVAILABLE HIRES"
      aside={aside}
      headers={[
        { label: "Position", width: "24%" },
        ...STAT_HEADERS,
        { label: "Skills", width: "30%" },
        { label: "Allowed", className: "num" },
        { label: "Cost", className: "num" },
        { label: "", width: "96px" },
      ]}
    >
      {rows.map((row) => (
        <HireTableRow key={`hire-${row.template.positionName}`} row={row} roster={roster} colors={colors} onHirePlayer={onHirePlayer} />
      ))}
    </BloodBowlTable>
  );
}

function AllowedCell({ allowance }: { allowance: PositionAllowance }) {
  const full = allowance.hired >= allowance.max;
  return (
    <td
      className={`num font-hud-label text-hud-base font-bold tabular-nums ${
        full ? "text-hud-mute" : "text-hud-bone"
      }`}
      data-testid="hire-allowance"
      title={`${String(allowance.hired)} hired of ${String(allowance.max)} allowed`}
    >
      {allowance.hired} / {allowance.max}
    </td>
  );
}

export function StatCells({ stats }: { stats: PlayerStats }) {
  return (
    <>
      {statValues(stats).map((value, index) => (
        <td
          key={index}
          className="num font-hud-display text-hud-lg leading-none text-hud-bone"
        >
          {value}
        </td>
      ))}
    </>
  );
}
