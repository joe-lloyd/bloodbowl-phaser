import type { ReactNode } from "react";
import type { PlayerStats } from "../../../types/Player";
import { type Skill, SKILL_DEFINITIONS } from "../../../types/Skills";
import { Tooltip } from "../componentWarehouse/Tooltip";
import { STAT_LABELS, statValues } from "./statHeaders";

export function StatBoxes({ stats }: { stats: PlayerStats }) {
  const values = statValues(stats);
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {STAT_LABELS.map((label, index) => (
        <span key={label} className="grid justify-items-center rounded-[2px] border border-hud-edge bg-black/25 pb-1 pt-0.5 font-hud-label text-hud-base font-bold leading-[18px] text-hud-bone">
          <span className="text-hud-2xs tracking-[0.12em] text-hud-dim">{label}</span>
          {values[index]}
        </span>
      ))}
    </div>
  );
}

export function CareerLine({ numbers }: { numbers: [string, number][] }) {
  return (
    <div className="flex flex-wrap gap-x-3.5 gap-y-1 font-hud-label text-hud-xs font-semibold uppercase tracking-[0.06em] text-hud-dim">
      {numbers.map(([label, value]) => (
        <span key={label}>
          {label}
          <b className={value ? "ml-1 text-hud-bone" : "ml-1 text-hud-mute"}>{value}</b>
        </span>
      ))}
    </div>
  );
}

export function CardNumber({ value }: { value: number }) {
  return (
    <span data-slot-number className="w-6 flex-none text-center font-hud-display text-hud-xl text-hud-dim">
      {value}
    </span>
  );
}

interface CardHeadProps {
  lead?: ReactNode;
  portrait: ReactNode;
  title: ReactNode;
  sub: ReactNode;
  end: ReactNode;
}

export function CardHead({ lead, portrait, title, sub, end }: CardHeadProps) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      {lead}
      {portrait}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">{title}</div>
        <div className="text-hud-xs text-hud-dim">{sub}</div>
      </div>
      {end}
    </div>
  );
}

export function SkillList({ skills, learned = [] }: { skills: Skill[]; learned?: Skill[] }) {
  if (skills.length === 0) {
    return <span className="text-hud-mute">None</span>;
  }
  return (
    <div className="flex flex-wrap gap-x-1 gap-y-0.5 text-hud-sm text-hud-bone">
      {skills.map((skill, index) => (
        <span key={`${skill.type}-${String(index)}`}>
          <Tooltip content={SKILL_DEFINITIONS[skill.type].description}>
            <span
              data-learned={learned.includes(skill) || undefined}
              className="cursor-help underline decoration-hud-gold/40 decoration-dotted underline-offset-2"
            >
              {skill.type}
              {skill.parameter == null ? "" : ` (${String(skill.parameter)})`}
            </span>
          </Tooltip>
          {index < skills.length - 1 ? "," : ""}
        </span>
      ))}
    </div>
  );
}
