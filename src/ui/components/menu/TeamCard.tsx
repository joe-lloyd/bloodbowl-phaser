import { type ReactNode } from "react";
import { Link } from "react-router-dom";
import { deleteTeam, getTeamById } from "../../../game/managers/TeamManager";
import { calculateTeamValue, type Team } from "../../../types/Team";
import { HudButton } from "../componentWarehouse/HudKit";
import { TeamLineup } from "../common/TeamLineup";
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
          <TeamLineup team={team} />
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

async function removeTeam(team: Team): Promise<boolean> {
  const latest = getTeamById(team.id);
  if (latest?.computerCoached && latest.activeCompetitionId) {
    alert(
      "This computer team is still playing in a competition. Delete it once the competition is over."
    );
    return false;
  }
  if (!confirm("Are you sure you want to delete this team?")) return false;
  try {
    await deleteTeam(team.id);
    return true;
  } catch (reason) {
    alert(reason instanceof Error ? reason.message : String(reason));
    return false;
  }
}

export function DeleteTeamButton({
  team,
  onDeleted,
}: {
  team: Team;
  onDeleted: () => void;
}) {
  return (
    <HudButton
      variant="danger"
      size="sm"
      onClick={() =>
        void removeTeam(team).then((deleted) => {
          if (deleted) onDeleted();
        })
      }
      aria-label="Delete team"
      title="Delete team"
    >
      <span aria-hidden>✕</span>
    </HudButton>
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
