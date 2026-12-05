import type { PositionAllowance } from "../../../game/rules/teamPricing";
import type { PlayerTemplate } from "../../../types/Player";
import type { TeamColors, TeamRoster } from "../../../types/Team";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { HudButton, Panel, PanelHeader } from "../componentWarehouse/HudKit";
import { formatGold } from "../TeamManagement/TeamStatsOverview";
import { CardHead, SkillList, StatBoxes } from "./playerCard";

export interface HireRow {
  template: PlayerTemplate;
  refusal: string | undefined;
  allowance: PositionAllowance;
}

interface HireCardsProps {
  rows: HireRow[];
  roster: TeamRoster;
  colors: TeamColors;
  aside: string;
  onHirePlayer: (positionName: string) => void;
}

function Allowance({ allowance }: { allowance: PositionAllowance }) {
  const full = allowance.hired >= allowance.max;
  return (
    <span data-testid="hire-allowance" className="font-hud-label font-bold uppercase tracking-[0.06em]">
      <span className={full ? "text-hud-mute" : "text-hud-bone"}>
        {allowance.hired} / {allowance.max}
      </span>{" "}
      hired
    </span>
  );
}

function HireCard({ row, props }: { row: HireRow; props: HireCardsProps }) {
  const { template, refusal } = row;
  return (
    <div data-testid="hire-card" className="grid gap-2 border-b border-white/[0.06] px-2.5 pb-3 pt-2.5 last:border-b-0">
      <CardHead
        portrait={<PlayerPortrait rosterName={props.roster.rosterName} positionName={template.positionName} colors={props.colors} size={40} />}
        title={<span className="font-hud-label text-hud-base font-bold uppercase tracking-[0.03em] text-hud-bone">{template.positionName}</span>}
        sub={<Allowance allowance={row.allowance} />}
        end={<span className="flex-none font-hud-label text-hud-base font-bold text-hud-gold">{formatGold(template.cost)}</span>}
      />
      <StatBoxes stats={template.stats} />
      <SkillList skills={template.skills} />
      <div className="flex items-center gap-2.5">
        <span className="flex-1 text-hud-xs text-hud-bad-soft">{refusal}</span>
        <HudButton
          size="sm"
          variant="secondary"
          onClick={() => {
            props.onHirePlayer(template.positionName);
          }}
          disabled={refusal !== undefined}
          title={refusal}
        >
          HIRE
        </HudButton>
      </div>
    </div>
  );
}

export function HireCards(props: HireCardsProps) {
  return (
    <Panel className="w-full">
      <PanelHeader as="h2" title="AVAILABLE HIRES" aside={props.aside} className="px-4" />
      <div data-testid="hire-cards">
        {props.rows.map((row) => (
          <HireCard key={row.template.positionName} row={row} props={props} />
        ))}
      </div>
    </Panel>
  );
}
