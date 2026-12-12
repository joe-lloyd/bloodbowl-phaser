import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  fetchAllCoachTeams,
  type OwnedTeam,
} from "../../../firebase/cloudTeamRepository";
import { getTeamMode } from "../../../game/rules/teamLifecycle";
import { useAuth } from "../../hooks/useAuth";
import {
  EmptyState,
  HudButton,
  hudButtonClass,
  Notice,
  PageShell,
} from "../componentWarehouse/HudKit";
import { EmptyLibrary, LibraryHeader, TeamArt } from "../menu/TeamCard";
import { useSignIn } from "../menu/signIn";

function SharedCard({ team }: Pick<OwnedTeam, "team">) {
  return (
    <article className="mn-tcard mn-anim">
      <TeamArt team={team} />
      <div className="mn-tcard-body">
        <h2 className="mn-tcard-name">{team.name}</h2>
        <p className="mn-tcard-meta">
          {team.rosterName} · {team.wins}W {team.draws}D {team.losses}L
        </p>
        <p className="hud-label">{getTeamMode(team)} · {team.players.length} players</p>
        <details className="mt-2">
          <summary className={hudButtonClass("secondary", "md", true)}>
            View roster
          </summary>
          <p className="mt-3">Coach {team.coachName || "Unnamed"}</p>
          <ol className="mt-2 space-y-1 text-hud-sm">
            {team.players.map((player) => (
              <li key={player.id}>
                <span className="tabular-nums text-hud-mute">#{player.number}</span>{" "}
                {player.playerName} · <span className="text-hud-dim">{player.positionName}</span>
              </li>
            ))}
          </ol>
        </details>
      </div>
    </article>
  );
}

function OtherTeams({ uid }: { uid: string }) {
  const [teams, setTeams] = useState<OwnedTeam[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void fetchAllCoachTeams()
      .then((all) => {
        setTeams(all.filter((owned) => owned.ownerUid !== uid));
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : String(reason));
      });
  }, [uid]);

  if (error) return <Notice tone="bad" role="alert">{error}</Notice>;
  if (!teams) return <p role="status">Loading shared teams…</p>;
  if (teams.length === 0) return <EmptyState title="No other coach has saved a team yet." />;
  return (
    <div className="mn-grid items-start">
      {teams.map(({ ownerUid, team }) => (
        <SharedCard key={`${ownerUid}:${team.id}`} team={team} />
      ))}
    </div>
  );
}

export function SharedTeamBrowser() {
  const { user } = useAuth();
  const signIn = useSignIn();
  const mine = <Link className={hudButtonClass()} to="/build-team">My teams</Link>;
  return (
    <PageShell className="mn-library">
      {user ? (
        <>
          <LibraryHeader title="Shared teams">{mine}</LibraryHeader>
          <nav className="mn-tabs mn-library-tabs" aria-label="Team library">
            <Link to="/build-team">My teams</Link>
            <Link to="/build-team?tab=computer">Computer teams</Link>
            <Link to="/shared-teams" aria-current="page">Shared teams</Link>
          </nav>
          <OtherTeams key={user.uid} uid={user.uid} />
        </>
      ) : (
        <EmptyLibrary title="Shared teams" description="Sign in to browse other coaches’ teams.">
          <HudButton variant="primary" onClick={() => void signIn().catch(() => undefined)}>
            Sign in
          </HudButton>
          {mine}
        </EmptyLibrary>
      )}
    </PageShell>
  );
}
