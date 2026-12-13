import { useEffect, useState } from "react";
import {
  fetchAllCoachTeams,
  type OwnedTeam,
} from "../../../firebase/cloudTeamRepository";
import { getTeamMode } from "../../../game/rules/teamLifecycle";
import { useAuth } from "../../hooks/useAuth";
import {
  EmptyState,
  HudButton,
  Notice,
  PageShell,
} from "../componentWarehouse/HudKit";
import { EmptyLibrary, TeamArt } from "../menu/TeamCard";
import { TeamsHeader } from "../menu/TeamsHeader";
import { LibraryDialog } from "../menu/LibraryDialog";
import { useSignIn } from "../menu/signIn";

function SharedCard({ team }: Pick<OwnedTeam, "team">) {
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <article className="mn-tcard mn-anim">
      <TeamArt team={team} />
      <div className="mn-tcard-body">
        <h2 className="mn-tcard-name">{team.name}</h2>
        <p className="mn-tcard-meta">
          {team.rosterName} · {team.wins}W {team.draws}D {team.losses}L
        </p>
        <p className="hud-label">{getTeamMode(team)} · {team.players.length} players</p>
        <HudButton block className="mt-2" onClick={() => {
          setOpen(true);
        }}>
          View roster
        </HudButton>
        {open && (
          <LibraryDialog label={team.name} onDismiss={close}>
            <header>
              <h2>{team.name}</h2>
              <HudButton onClick={close}>Close</HudButton>
            </header>
            {team.coachName && <p className="mn-tcard-meta">Coach {team.coachName}</p>}
            {team.players.length === 0 ? (
              <p className="mt-4">No players hired yet.</p>
            ) : (
              <table>
                <thead>
                  <tr><th>#</th><th>Player</th><th>Position</th></tr>
                </thead>
                <tbody>
                  {team.players.map((player) => (
                    <tr key={player.id}>
                      <td>{player.number}</td>
                      <td>{player.playerName}</td>
                      <td>{player.positionName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </LibraryDialog>
        )}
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
  return (
    <PageShell className="mn-library">
      <TeamsHeader current="shared" />
      {user ? (
        <OtherTeams key={user.uid} uid={user.uid} />
      ) : (
        <EmptyLibrary title="Shared teams" description="Sign in to browse other coaches’ teams.">
          <HudButton variant="primary" onClick={() => void signIn().catch(() => undefined)}>
            Sign in
          </HudButton>
        </EmptyLibrary>
      )}
    </PageShell>
  );
}
