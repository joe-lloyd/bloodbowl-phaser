import { type ReactNode } from "react";
import { Link } from "react-router-dom";
import { deleteTeam, getTeamById } from "../../../game/managers/TeamManager";
import { calculateTeamValue, type Team } from "../../../types/Team";
import { hudButtonClass } from "../componentWarehouse/HudKit";
import { TeamLineup } from "../common/TeamLineup";
import { numToHex } from "../TeamManagement/TeamStatsOverview";
import { VenueArt } from "./SavedMatch";
import "./cards.css";

export function LibraryHeader({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <header className="mn-library-head">
      <h1>{title}</h1>
      {children}
    </header>
  );
}

export function EmptyLibrary({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="mn-empty-library">
      <VenueArt venue="stadium" />
      <h2>{title}</h2>
      <p>{description}</p>
      <div className="flex flex-wrap gap-3">{children}</div>
    </section>
  );
}

export function NewTeamLink() {
  return (
    <Link className={hudButtonClass("primary")} to="/build-team/new-team">
      <span aria-hidden>+</span> Build a team
    </Link>
  );
}

export function TeamArt({ team, tag }: { team: Team; tag?: string | null }) {
  return (
    <span
      className="mn-turf"
      style={{ borderBottomColor: numToHex(team.colors.primary) }}
    >
      <TeamLineup team={team} />
      {tag && <span className="mn-tcard-tag">{tag}</span>}
    </span>
  );
}

export function TeamCard({
  team,
  to,
  meta,
  tag,
  onDeleted,
}: {
  team: Team;
  to: string;
  meta: string;
  tag: string | null;
  onDeleted: () => void;
}) {
  const value = Math.round(calculateTeamValue(team) / 1000);
  const roster = team.name.toLowerCase().includes(team.rosterName.toLowerCase())
    ? null
    : team.rosterName;
  return (
    <article className="mn-tcard mn-anim" data-testid="team-card">
      <Link to={to} className="mn-tcard-link">
        <TeamArt team={team} tag={tag} />
        <span className="mn-tcard-body">
          <span className="mn-tcard-name">
            {team.name}
            {team.club && <span className="mn-manage">Manage →</span>}
          </span>
          <span className="mn-tcard-meta">
            {[roster, `${String(value)}k`, meta].filter(Boolean).join(" · ")}
          </span>
        </span>
      </Link>
      <button
        type="button"
        className="mn-tcard-delete"
        onClick={() => void removeTeam(team).then((deleted) => {
          if (deleted) onDeleted();
        })}
        aria-label="Delete team"
        title={`Delete ${team.name}`}
      >
        <svg className="mn-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7" />
        </svg>
      </button>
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
  if (!confirm(`Delete ${team.name}? This cannot be undone.`)) return false;
  try {
    await deleteTeam(team.id);
    return true;
  } catch (reason) {
    alert(reason instanceof Error ? reason.message : String(reason));
    return false;
  }
}
