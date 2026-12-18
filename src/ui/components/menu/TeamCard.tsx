import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { deleteTeam, getTeamById } from "../../../game/managers/TeamManager";
import { calculateTeamValue, type Team } from "../../../types/Team";
import { mustAdvance } from "../../../game/progression/progression";
import { getTeamMode } from "../../../game/rules/teamLifecycle";
import { errorText } from "../../errorText";
import {
  type BackTarget,
  HudButton,
  hudButtonClass,
  Notice,
  WithBack,
} from "../componentWarehouse/HudKit";
import { TeamLineup } from "../common/TeamLineup";
import { EmblemSvg } from "../common/EmblemSvg";
import { numToHex } from "../TeamManagement/TeamStatsOverview";
import { LibraryDialog } from "./LibraryDialog";
import { VenueArt } from "./SavedMatch";
import "./cards.css";

export function LibraryHeader({
  title,
  detail,
  back,
  children,
}: {
  title: string;
  detail?: string;
  back?: BackTarget | undefined;
  children?: ReactNode;
}) {
  return (
    <header className="mn-library-head">
      <WithBack back={back}>
        {detail && detail !== title ? (
          <div className="mn-library-title">
            <h1>{title}</h1>
            <p data-testid="library-detail">{detail}</p>
          </div>
        ) : (
          <h1>{title}</h1>
        )}
      </WithBack>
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

export function PlusRing() {
  return (
    <span className="mn-add-ring" aria-hidden="true">
      <svg className="mn-icon" viewBox="0 0 24 24">
        <path d="M12 5v14M5 12h14" />
      </svg>
    </span>
  );
}

export function AddCard({ to, label, meta }: { to: string; label: string; meta: string }) {
  return (
    <article className="mn-tcard mn-tcard-add mn-anim">
      <Link to={to} className="mn-tcard-link">
        <span className="mn-turf">
          <span className="mn-lineup" />
          <PlusRing />
        </span>
        <span className="mn-tcard-body">
          <span className="mn-tcard-name">{label}</span>
          <span className="mn-tcard-meta">{meta}</span>
        </span>
      </Link>
    </article>
  );
}

export function TeamArt({ team, tag }: { team: Team; tag?: string | null }) {
  const turf = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (ready || !turf.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) setReady(true);
    }, { root: turf.current.closest(".mn-main"), rootMargin: "360px 0px" });
    observer.observe(turf.current);
    return () => {
      observer.disconnect();
    };
  }, [ready]);
  return (
    <span
      ref={turf}
      className="mn-turf"
      style={{ borderBottomColor: numToHex(team.colors.primary) }}
    >
      {ready ? <TeamLineup team={team} /> : <span className="mn-lineup" />}
      {team.emblem && (
        <span className="mn-turf-emblem">
          <EmblemSvg emblem={team.emblem} colors={team.colors} height={52} />
        </span>
      )}
      {tag && <span className="mn-tcard-tag">{tag}</span>}
    </span>
  );
}

function developmentTag(team: Team) {
  const pending = team.pendingDevelopment ?? [];
  if (
    team.players.some((player) => mustAdvance(player)) ||
    pending.some(({ kind }) =>
      kind === "sevens-skill-selection" || kind === "advanced-league-advancement"
    )
  ) return "Skill pending";
  return pending.length > 0 ? "Action pending" : null;
}

export function TeamCard({
  team,
  to,
  meta,
  tag = developmentTag(team),
  onDeleted,
}: {
  team: Team;
  to: string;
  meta: string;
  tag?: string | null;
  onDeleted: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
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
        onClick={() => {
          setConfirming(true);
        }}
        aria-label="Delete team"
        title={`Delete ${team.name}`}
      >
        <svg className="mn-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7" />
        </svg>
      </button>
      {confirming && (
        <DeleteTeamDialog
          team={team}
          onDeleted={onDeleted}
          onDismiss={() => {
            setConfirming(false);
          }}
        />
      )}
    </article>
  );
}

function deletionWarning(team: Team) {
  const pending = developmentTag(team);
  if (pending === "Skill pending") return "You’ll lose the team and its pending skill choice.";
  if (pending) return "You’ll lose the team and its pending development.";
  if (team.club) return "You’ll lose the club and its career history.";
  return getTeamMode(team) === "draft"
    ? "You’ll lose this draft and its roster."
    : "You’ll lose this team and its match history.";
}

function DeleteTeamDialog({
  team,
  onDeleted,
  onDismiss,
}: {
  team: Team;
  onDeleted: () => void;
  onDismiss: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const title = `Delete ${team.name}?`;
  const locked = team.computerCoached && team.activeCompetitionId;
  const remove = async () => {
    setBusy(true);
    try {
      const latest = getTeamById(team.id);
      if (latest?.computerCoached && latest.activeCompetitionId) {
        setError("This computer team is still playing in a competition.");
        return;
      }
      await deleteTeam(team.id);
      onDismiss();
      onDeleted();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <LibraryDialog
      label={title}
      onDismiss={() => {
        if (!busy) onDismiss();
      }}
    >
      <h2>{title}</h2>
      <p className="my-4">
        {locked
          ? "This computer team is playing in a competition. You can delete it when the competition ends."
          : deletionWarning(team)}
      </p>
      {error && <Notice tone="bad" role="alert" className="mb-4">{error}</Notice>}
      <div className="flex flex-wrap justify-between gap-2">
        <HudButton disabled={busy} onClick={onDismiss}>Keep team</HudButton>
        {!locked && (
          <HudButton variant="danger" disabled={busy} onClick={() => void remove()}>
            {busy ? "Deleting…" : "Delete team"}
          </HudButton>
        )}
      </div>
    </LibraryDialog>
  );
}
