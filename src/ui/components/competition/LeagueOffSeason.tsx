import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  beginRedraft,
  canStartOffSeason,
  confirmLeagueRedraft,
  deadlinePassed,
  dropFromNextSeason,
  extendRedraftDeadline,
  leagueSeason,
  pendingRedraftBudget,
  startNextSeason,
  startOffSeason,
  waitingForRedraft,
} from "../../../competition/leagueSeasons";
import { getCompetition } from "../../../competition/repository";
import { canStartPlayOffs, startLeaguePlayOffs } from "../../../competition/leaguePlayOffs";
import { PLAY_OFF_PRIZES } from "../../../competition/seasonEnd";
import type { CompetitionDoc, CompetitionEntrant, LeagueDoc } from "../../../competition/types";
import { getTeamById } from "../../../game/managers/TeamManager";
import { thousands } from "../../../game/rules/club";
import { LEAGUE_REDRAFT_BONUS, leagueRedraftCap } from "../../../game/rules/redraft";
import type { PendingRedraft, Team } from "../../../types/Team";
import { errorText } from "../../errorText";
import { RedraftForm } from "../common/RedraftForm";
import { HudButton, Notice, Section } from "../componentWarehouse/HudKit";
import { deadlineText } from "./labels";

interface OffSeasonProps {
  league: LeagueDoc;
  onChange: (competition: CompetitionDoc) => void;
  uid: string | undefined;
}

const DEADLINE_CHOICES = [3, 7, 14] as const;
const EXTENSION_DAYS = 3;

function budgetText(team: Team, pending: PendingRedraft, budget: number): string {
  const parts = [
    `${thousands(pending.draftBudget)}, plus ${thousands(team.treasury)} in the treasury`,
    `plus ${thousands(LEAGUE_REDRAFT_BONUS.played)} for each of ${String(pending.played)} games played`,
    `${thousands(LEAGUE_REDRAFT_BONUS.win)} for each of ${String(pending.wins)} wins`,
    `and ${thousands(LEAGUE_REDRAFT_BONUS.draw)} for each of ${String(pending.draws)} draws`,
  ].join(", ");
  const cap = leagueRedraftCap(pending.draftBudget);
  return budget === cap ? `${parts}, capped at ${thousands(cap)}.` : `${parts}.`;
}

function isOrganizer(league: LeagueDoc, uid: string | undefined): boolean {
  return league.organizerUid === null || league.organizerUid === uid;
}

function mayRedraft(league: LeagueDoc, entrant: CompetitionEntrant, uid: string | undefined): boolean {
  if (!getTeamById(entrant.teamId)) return false;
  return league.online ? entrant.ownerUid === uid : isOrganizer(league, uid);
}

async function reload(league: LeagueDoc): Promise<CompetitionDoc> {
  return (await getCompetition("league", league.id)) ?? league;
}

function useAction(onError: (error: string) => void) {
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      onError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

interface WaitingTeamProps {
  entrant: CompetitionEntrant;
  canRedraft: boolean;
  canDrop: boolean;
  onRedraft: () => void;
  onDrop: () => void;
}

function WaitingTeam({ entrant, canRedraft, canDrop, onRedraft, onDrop }: WaitingTeamProps) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-1">
      <span className="font-hud-body text-hud-base">
        {entrant.name}
        {entrant.coachName && <span className="text-hud-dim"> ({entrant.coachName})</span>}
      </span>
      <span className="flex gap-2">
        {canRedraft && <HudButton size="sm" onClick={onRedraft}>Redraft</HudButton>}
        {canDrop && <HudButton size="sm" onClick={onDrop}>Drop</HudButton>}
      </span>
    </li>
  );
}

function Redrafting({ team, league, onChange, onClose }: Omit<OffSeasonProps, "uid"> & { team: Team; onClose: () => void }) {
  const pending = team.pendingRedraft;
  if (!pending) return null;
  const budget = pendingRedraftBudget(team, pending);
  return (
    <RedraftForm
      team={team}
      budget={budget}
      budgetText={budgetText(team, pending, budget)}
      onConfirm={async (choice) => {
        await confirmLeagueRedraft(team.id, choice);
        onChange(await reload(league));
        onClose();
      }}
    />
  );
}

function DeadlineLine({ league, organizer, onExtend }: { league: LeagueDoc; organizer: boolean; onExtend: () => void }) {
  const deadline = league.offSeason?.deadline;
  if (deadline === undefined) return null;
  if (!deadlinePassed(league))
    return <p className="mb-4 font-hud-body text-hud-sm text-hud-dim">Coaches redraft by {deadlineText(deadline)}.</p>;
  if (!organizer || waitingForRedraft(league).length === 0) return null;
  return (
    <Notice tone="warn" role="status" className="mb-4">
      <p>The redraft deadline has passed. Drop each team still waiting, or give the coaches more time.</p>
      <HudButton size="sm" className="mt-3" onClick={onExtend}>
        Give {EXTENSION_DAYS} more days
      </HudButton>
    </Notice>
  );
}

function OffSeasonUnderway({ league, onChange, uid }: OffSeasonProps) {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [redrafting, setRedrafting] = useState<Team | null>(null);
  const { busy, run } = useAction(setError);
  const organizer = isOrganizer(league, uid);
  const waiting = waitingForRedraft(league);
  const canDrop = league.online !== undefined && organizer && deadlinePassed(league);
  const begin = () =>
    run(async () => {
      const next = await startNextSeason(league);
      onChange(await reload(league));
      await navigate(`/leagues/${next.id}`);
    });
  return (
    <Section title="Off-season">
      <DeadlineLine
        league={league}
        organizer={organizer}
        onExtend={() => void run(async () => { onChange(await extendRedraftDeadline(league, EXTENSION_DAYS)); })}
      />
      {waiting.length > 0 && (
        <ul className="mb-4">
          {waiting.map((entrant) => (
            <WaitingTeam
              key={entrant.id}
              entrant={entrant}
              canRedraft={mayRedraft(league, entrant, uid)}
              canDrop={canDrop}
              onRedraft={() => void run(async () => { setRedrafting(await beginRedraft(league, entrant.teamId)); })}
              onDrop={() => void run(async () => { onChange(await dropFromNextSeason(league, entrant.id)); })}
            />
          ))}
        </ul>
      )}
      {redrafting && (
        <Redrafting key={redrafting.id} team={redrafting} league={league} onChange={onChange} onClose={() => { setRedrafting(null); }} />
      )}
      {error && <Notice tone="bad" role="alert" className="mb-4">{error}</Notice>}
      {organizer && (
        <HudButton variant="primary" disabled={busy || waiting.length > 0} onClick={() => void begin()}>
          Start season {leagueSeason(league) + 1}
        </HudButton>
      )}
    </Section>
  );
}

function NextSeasonLink({ league }: { league: LeagueDoc }) {
  const navigate = useNavigate();
  if (!league.nextSeasonId) return null;
  const to = `/leagues/${league.nextSeasonId}`;
  return (
    <Section title="Off-season">
      <HudButton onClick={() => void navigate(to)}>Go to season {leagueSeason(league) + 1}</HudButton>
    </Section>
  );
}

function DeadlinePicker({ days, onPick }: { days: number; onPick: (days: number) => void }) {
  return (
    <label className="mb-4 flex flex-wrap items-center gap-3 font-hud-body text-hud-base">
      Coaches redraft within
      <select
        className="hud-field w-auto"
        value={days}
        onChange={(event) => {
          onPick(Number(event.target.value));
        }}
      >
        {DEADLINE_CHOICES.map((choice) => (
          <option key={choice} value={choice}>
            {choice} days
          </option>
        ))}
      </select>
    </label>
  );
}

function useCompetition(type: "tournament", id: string | undefined): CompetitionDoc | null | undefined {
  const [found, setFound] = useState<CompetitionDoc | null | undefined>(undefined);
  useEffect(() => {
    if (!id) return;
    let live = true;
    void getCompetition(type, id).then((loaded) => {
      if (live) setFound(loaded);
    });
    return () => {
      live = false;
    };
  }, [type, id]);
  return found;
}

function PlayOffsButton({ league, onChange }: Omit<OffSeasonProps, "uid">) {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const { busy, run } = useAction(setError);
  if (!canStartPlayOffs(league)) return null;
  const start = () =>
    run(async () => {
      const started = await startLeaguePlayOffs(league);
      onChange(started.league);
      await navigate(`/tournaments/${started.playOffs.id}`);
    });
  return (
    <>
      <HudButton variant="primary" className="mb-4 mr-3" disabled={busy} onClick={() => void start()}>
        Start the play-offs
      </HudButton>
      {error && <Notice tone="bad" role="alert" className="mb-4">{error}</Notice>}
    </>
  );
}

function StartOffSeason({ league, onChange, prizes = false }: Omit<OffSeasonProps, "uid"> & { prizes?: boolean }) {
  const [error, setError] = useState("");
  const [days, setDays] = useState<number>(7);
  const { busy, run } = useAction(setError);
  const start = () =>
    run(async () => {
      onChange(await startOffSeason(league, league.online ? { deadlineDays: days } : {}));
    });
  return (
    <Section title="Season end">
      <PlayOffsButton league={league} onChange={onChange} />
      <p className="mb-4 font-hud-body text-hud-sm text-hud-dim">
        {prizes
          ? `The play-off prizes of ${thousands(PLAY_OFF_PRIZES.champion)}, ${thousands(PLAY_OFF_PRIZES["runner-up"])} and ${thousands(PLAY_OFF_PRIZES.third)}, and the League Trophy, are paid out as the off-season starts. `
          : ""}
        Every team rests and redrafts for season {leagueSeason(league) + 1}. Computer teams
        redraft themselves.
      </p>
      {league.online && <DeadlinePicker days={days} onPick={setDays} />}
      {error && <Notice tone="bad" role="alert" className="mb-4">{error}</Notice>}
      <HudButton disabled={busy} onClick={() => void start()}>
        Start the off-season
      </HudButton>
    </Section>
  );
}

function PlayOffsUnderway({ league, onChange, uid }: OffSeasonProps) {
  const navigate = useNavigate();
  const playOffs = useCompetition("tournament", league.playOffsId);
  const finished = playOffs === null || playOffs?.status === "complete";
  if (finished && isOrganizer(league, uid))
    return <StartOffSeason league={league} onChange={onChange} prizes={playOffs !== null} />;
  const to = `/tournaments/${league.playOffsId ?? ""}`;
  return (
    <Section title="Play-offs">
      <HudButton onClick={() => void navigate(to)}>Go to the play-offs</HudButton>
    </Section>
  );
}

export function LeagueOffSeason({ league, onChange, uid }: OffSeasonProps) {
  if (league.nextSeasonId) return <NextSeasonLink league={league} />;
  if (league.offSeason) return <OffSeasonUnderway league={league} onChange={onChange} uid={uid} />;
  if (league.playOffsId) return <PlayOffsUnderway league={league} onChange={onChange} uid={uid} />;
  if (canStartOffSeason(league) && isOrganizer(league, uid))
    return <StartOffSeason league={league} onChange={onChange} />;
  return null;
}
