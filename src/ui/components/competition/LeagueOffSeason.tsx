import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  canStartOffSeason,
  confirmLeagueRedraft,
  leagueSeason,
  pendingRedraftBudget,
  startNextSeason,
  startOffSeason,
  waitingForRedraft,
} from "../../../competition/leagueSeasons";
import { getCompetition } from "../../../competition/repository";
import type { CompetitionDoc, CompetitionEntrant, LeagueDoc } from "../../../competition/types";
import { getTeamById } from "../../../game/managers/TeamManager";
import { thousands } from "../../../game/rules/club";
import { leagueRedraftBonus, leagueRedraftCap } from "../../../game/rules/redraft";
import type { PendingRedraft, Team } from "../../../types/Team";
import { errorText } from "../../errorText";
import { RedraftForm } from "../common/RedraftForm";
import { HudButton, Notice, Section } from "../componentWarehouse/HudKit";

interface OffSeasonProps {
  league: LeagueDoc;
  onChange: (competition: CompetitionDoc) => void;
}

function perGame(pending: PendingRedraft, results: Partial<PendingRedraft>): string {
  return thousands(
    leagueRedraftBonus(pending.draftBudget, { played: 0, wins: 0, draws: 0, ...results })
  );
}

function budgetText(team: Team, pending: PendingRedraft, budget: number): string {
  const parts = [
    `${thousands(pending.draftBudget)}, plus ${thousands(team.treasury)} in the treasury`,
    `plus ${perGame(pending, { played: 1 })} for each of ${String(pending.played)} games played`,
    `${perGame(pending, { wins: 1 })} for each of ${String(pending.wins)} wins`,
    `and ${perGame(pending, { draws: 1 })} for each of ${String(pending.draws)} draws`,
  ].join(", ");
  const cap = leagueRedraftCap(pending.draftBudget);
  return budget === cap ? `${parts}, capped at ${thousands(cap)}.` : `${parts}.`;
}

async function reload(league: LeagueDoc): Promise<CompetitionDoc> {
  return (await getCompetition("league", league.id)) ?? league;
}

function WaitingTeam({
  entrant,
  onRedraft,
}: {
  entrant: CompetitionEntrant;
  onRedraft: (team: Team) => void;
}) {
  const team = getTeamById(entrant.teamId);
  return (
    <li className="flex items-center justify-between gap-3 py-1">
      <span className="font-hud-body text-hud-base">{entrant.name}</span>
      {team?.pendingRedraft ? (
        <HudButton size="sm" onClick={() => { onRedraft(team); }}>
          Redraft
        </HudButton>
      ) : (
        <span className="font-hud-body text-hud-sm text-hud-dim">Not in this library</span>
      )}
    </li>
  );
}

function Redrafting({ team, league, onChange, onClose }: OffSeasonProps & { team: Team; onClose: () => void }) {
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

function OffSeasonUnderway({ league, onChange }: OffSeasonProps) {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [redrafting, setRedrafting] = useState<Team | null>(null);
  const { busy, run } = useAction(setError);
  const waiting = waitingForRedraft(league);
  const begin = () =>
    run(async () => {
      const next = await startNextSeason(league);
      onChange(await reload(league));
      await navigate(`/leagues/${next.id}`);
    });
  return (
    <Section title="Off-season">
      {waiting.length > 0 && (
        <ul className="mb-4">
          {waiting.map((entrant) => (
            <WaitingTeam key={entrant.id} entrant={entrant} onRedraft={setRedrafting} />
          ))}
        </ul>
      )}
      {redrafting && (
        <Redrafting key={redrafting.id} team={redrafting} league={league} onChange={onChange} onClose={() => { setRedrafting(null); }} />
      )}
      {error && <Notice tone="bad" role="alert" className="mb-4">{error}</Notice>}
      <HudButton variant="primary" disabled={busy || waiting.length > 0} onClick={() => void begin()}>
        Start season {leagueSeason(league) + 1}
      </HudButton>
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

function StartOffSeason({ league, onChange }: OffSeasonProps) {
  const [error, setError] = useState("");
  const { busy, run } = useAction(setError);
  return (
    <Section title="Off-season">
      <p className="mb-4 font-hud-body text-hud-sm text-hud-dim">
        Every team rests and redrafts for season {leagueSeason(league) + 1}. Computer teams
        redraft themselves.
      </p>
      {error && <Notice tone="bad" role="alert" className="mb-4">{error}</Notice>}
      <HudButton
        variant="primary"
        disabled={busy}
        onClick={() => void run(async () => { onChange(await startOffSeason(league)); })}
      >
        Start the off-season
      </HudButton>
    </Section>
  );
}

export function LeagueOffSeason({ league, onChange, uid }: OffSeasonProps & { uid: string | undefined }) {
  if (league.online || (league.organizerUid !== null && league.organizerUid !== uid)) return null;
  if (league.nextSeasonId) return <NextSeasonLink league={league} />;
  if (league.offSeason) return <OffSeasonUnderway league={league} onChange={onChange} />;
  if (canStartOffSeason(league)) return <StartOffSeason league={league} onChange={onChange} />;
  return null;
}
