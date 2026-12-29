import { useState } from "react";
import {
  enterCompetition,
  leaveCompetition,
  removeEntrant,
  startOnlineCompetition,
} from "../../../competition/online";
import { checkTeamCompatibility } from "../../../competition/rosterRules";
import type { CompetitionDoc } from "../../../competition/types";
import { findRosterName } from "../../../data/RosterTemplates";
import { readSevensRuleset } from "../../../game/rules/sevensRuleset";
import { readGameType } from "../../../game/variants/gameTypes";
import type { Team } from "../../../types/Team";
import { errorText } from "../../errorText";
import { dismissCompetitionInvites } from "../../../firebase/invites";
import { useTeamLibrary } from "../../hooks/useTeamLibrary";
import { RosterLineup } from "../common/RosterLineup";
import { TeamLineup } from "../common/TeamLineup";
import { ask } from "../menu/ask";
import { useSignIn } from "../menu/signIn";
import { NewTeamLink } from "../menu/TeamCard";
import { HudButton, Panel } from "../componentWarehouse/HudKit";
import { CompetitionFriendInvites } from "./CompetitionFriendInvites";
import { coachLabel } from "./labels";

interface SignupProps {
  competition: CompetitionDoc;
  uid: string | null;
  onChange: (competition: CompetitionDoc) => void;
  onError: (error: string | null) => void;
}

function useAction(onError: SignupProps["onError"], onChange: SignupProps["onChange"]) {
  const [busy, setBusy] = useState(false);
  const run = (work: () => Promise<CompetitionDoc>) => {
    setBusy(true);
    onError(null);
    work()
      .then(onChange)
      .catch((reason: unknown) => {
        onError(errorText(reason));
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return { busy, run };
}

function eligibleTeams(competition: CompetitionDoc, library: Team[]): Team[] {
  const rules = {
    ruleset: readSevensRuleset(competition.ruleset),
    gameType: readGameType(competition.gameType),
  };
  return library.filter(
    (team) =>
      !team.computerCoached &&
      !team.activeCompetitionId &&
      checkTeamCompatibility(team, competition.rosterProfile, rules).compatible
  );
}

function EntryHelp() {
  return (
    <>
      <p>No eligible teams. You need a team that meets the rules and is free to enter.</p>
      <NewTeamLink />
    </>
  );
}

function EnterTeam({ competition, uid, onChange, onError }: SignupProps & { uid: string }) {
  const [library] = useTeamLibrary();
  const teams = eligibleTeams(competition, library);
  const [teamId, setTeamId] = useState("");
  const { busy, run } = useAction(onError, onChange);
  const team = teams.find((candidate) => candidate.id === teamId);
  if (teams.length === 0) return <EntryHelp />;
  return (
    <>
      {team && <div className="mn-signup-preview mn-anim"><TeamLineup team={team} /></div>}
      <select
        aria-label="Team to enter"
        value={teamId}
        onChange={(event) => { setTeamId(event.target.value); }}
        className="hud-field"
      >
        <option value="" disabled>
          Pick one of your teams…
        </option>
        {teams.map((candidate) => (
          <option key={candidate.id} value={candidate.id}>
            {candidate.name} ({candidate.rosterName})
          </option>
        ))}
      </select>
      <HudButton
        variant="primary"
        disabled={busy || !team}
        onClick={() => {
          if (team)
            run(async () => {
              const updated = await enterCompetition({ competition, team, uid });
              dismissCompetitionInvites({ uid, competitionId: competition.id }).catch((reason: unknown) => {
                console.warn("[competition] could not clear the invites to it", reason);
              });
              return updated;
            });
        }}
      >
        Enter team
      </HudButton>
    </>
  );
}

function OrganizerStart({ competition, onChange, onError }: SignupProps) {
  const { busy, run } = useAction(onError, onChange);
  const start = async () => {
    const sure = await ask({
      title: `Start the ${competition.type} now?`,
      body: "Sign-ups close and the fixtures are drawn.",
      yes: "Start now",
      no: "Not yet",
    });
    if (sure) run(() => startOnlineCompetition({ competition }));
  };
  const empty = Math.max(0, (competition.online?.places ?? 0) - competition.entrants.length);
  const fill = empty === 1 ? "1 computer team will fill the last place."
    : `${String(empty)} computer teams will fill the remaining places.`;
  return (
    <>
      <p className="mn-signup-fill">{empty > 0 ? `Start now and ${fill}` : "Every place is taken."}</p>
      <HudButton
        variant="primary"
        disabled={busy}
        onClick={() => void start()}
      >
        Start {competition.type}
      </HudButton>
    </>
  );
}

function SignupArt({ name }: { name: string }) {
  const roster = findRosterName(name);
  return roster ? <RosterLineup roster={roster} /> : null;
}

function SignupList({ competition, uid, organizer, onChange, onError }: SignupProps & { organizer: boolean }) {
  const { busy, run } = useAction(onError, onChange);
  const places = competition.online?.places ?? 0;
  const taken = competition.entrants.length;
  return (
    <Panel as="section" className="mn-signup-list">
      <header>
        <h2>{taken} of {places} places taken</h2>
        <progress aria-label="Places taken" value={taken} max={places} />
      </header>
      {taken > 0 && (
        <ul>
          {competition.entrants.map((entrant) => (
            <li key={entrant.id} data-testid="signup" className="mn-anim">
              <SignupArt name={entrant.rosterName} />
              <div>
                <strong>{entrant.name}</strong>
                <span>{[entrant.rosterName, coachLabel(entrant)].filter(Boolean).join(" · ")}</span>
              </div>
              {uid && entrant.ownerUid === uid ? (
                <HudButton size="sm" variant="ghost" disabled={busy} onClick={() => { run(() => leaveCompetition({ competition, uid, entrantId: entrant.id })); }}>
                  Leave
                </HudButton>
              ) : (
                organizer && (
                  <HudButton size="sm" variant="ghost" disabled={busy} onClick={() => { run(() => removeEntrant({ competition, entrantId: entrant.id })); }}>
                    Remove
                  </HudButton>
                )
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function EntryControls(props: SignupProps & { full: boolean }) {
  const { uid, full } = props;
  const signIn = useSignIn();
  if (full) return <p>Every place is taken.</p>;
  if (!uid) {
    return <HudButton variant="primary" onClick={() => void signIn().catch(() => undefined)}>Sign in to enter</HudButton>;
  }
  return <EnterTeam {...props} uid={uid} />;
}

function SignupActions(props: SignupProps & { organizer: boolean; full: boolean }) {
  const { competition, uid, organizer, full } = props;
  const entered = uid !== null && competition.participantUids.includes(uid);
  const showEntry = !full || !(entered || organizer);
  return (
    <div className="mn-signup-actions">
      {showEntry && (
        <Panel as="section" className="mn-signup-pane">
          <h2>{entered ? "Another team" : "Your entry"}</h2>
          <EntryControls {...props} />
        </Panel>
      )}
      {uid && (organizer || entered) && (
        <CompetitionFriendInvites competition={competition} uid={uid}>
          {organizer && <OrganizerStart {...props} />}
        </CompetitionFriendInvites>
      )}
    </div>
  );
}

export function SignupPanel(props: SignupProps) {
  const { competition, uid } = props;
  const organizer = uid !== null && competition.organizerUid === uid;
  const full = competition.entrants.length >= (competition.online?.places ?? 0);
  return (
    <div className="mn-signup-layout">
      <SignupList {...props} organizer={organizer} />
      <SignupActions {...props} organizer={organizer} full={full} />
    </div>
  );
}
