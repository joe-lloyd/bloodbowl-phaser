import { type ReactNode } from "react";
import { Link } from "react-router-dom";
import { calculateTeamValue, type Team } from "../../../types/Team";
import { RosterLineup } from "../common/RosterLineup";
import { numToHex } from "../TeamManagement/TeamStatsOverview";
import "./cards.css";

export function TeamCard({
  team,
  to,
  meta,
  chips,
  corner,
  children,
}: {
  team: Team;
  to: string;
  meta?: string;
  chips?: ReactNode;
  corner?: ReactNode;
  children?: ReactNode;
}) {
  const value = Math.round(calculateTeamValue(team) / 1000);
  return (
    <article className="mn-tcard mn-anim" data-testid="team-card">
      <Link to={to} className="mn-tcard-link">
        <span
          className="mn-turf"
          style={{ borderBottomColor: numToHex(team.colors.primary) }}
        >
          <RosterLineup roster={team.rosterName} />
        </span>
        <span className="mn-tcard-body">
          <span className="mn-tcard-name">{team.name}</span>
          <span className="mn-tcard-meta">
            {[team.rosterName, meta, `${String(value)}k`]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {chips && <span className="mn-tcard-chips">{chips}</span>}
        </span>
      </Link>
      {children && <div className="mn-tcard-extra">{children}</div>}
      {corner && <div className="mn-tcard-corner">{corner}</div>}
    </article>
  );
}

export function AddCard({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="mn-tcard mn-add">
      <span className="mn-ring" aria-hidden="true">
        +
      </span>
      {label}
    </Link>
  );
}

export function CardGrid({ children }: { children: ReactNode }) {
  return <div className="mn-grid">{children}</div>;
}
