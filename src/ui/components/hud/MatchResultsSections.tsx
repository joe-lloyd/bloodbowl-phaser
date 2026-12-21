import { type ReactNode, useId, useState } from "react";
import { venueArtPath } from "../../../game/presentation/matchStyle";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { type Team } from "../../../types/Team";
import { Title } from "../componentWarehouse/HudTitle";
import { type GameState, type MatchResult } from "../../../types/GameState";
import { type MatchStatsSummary } from "../../../game/progression/MatchStats";
import { earnsWinnings } from "../../../game/rules/winnings";
import { HudButton, HudTabs, hudTabId } from "../componentWarehouse/HudKit";
import { injuryLabel, playerLabel } from "./turnSummary";

export interface MatchWinnings {
  gold: Record<string, number>;
  fanFactors: Record<string, number>;
}

function endedEarlyLabel(teams: Team[], result: MatchResult): string {
  const conceding = teams.find((team) => team.id === result.concedingTeamId);
  const verb = result.reason === "concession" ? "conceded" : "forfeited";
  return conceding ? `${conceding.name} ${verb}` : `Match ${verb}`;
}

function penaltiesLabel(
  a: Team,
  b: Team,
  penalties: Record<string, number>
): string {
  const [wonA, wonB] = [penalties[a.id] ?? 0, penalties[b.id] ?? 0];
  return `${wonA > wonB ? a.name : b.name} win on Penalties, ${String(Math.max(wonA, wonB))}–${String(Math.min(wonA, wonB))}`;
}

function outcomeLabel(
  teams: Team[],
  score: Record<string, number>,
  result?: MatchResult
): string {
  if (result?.reason === "concession" || result?.reason === "forfeit") {
    return endedEarlyLabel(teams, result);
  }
  const [a, b] = teams;
  if (!a || !b) return "";
  const scoreA = score[a.id] ?? 0;
  const scoreB = score[b.id] ?? 0;
  if (scoreA !== scoreB) return `${scoreA > scoreB ? a.name : b.name} win`;
  return result?.penalties ? penaltiesLabel(a, b, result.penalties) : "Draw";
}

export function ResultHeader({ teams, state, awards, note }: {
  teams: Team[];
  state: GameState;
  awards: boolean;
  note: string | null;
}) {
  const [a, b] = teams;
  const venue = venueArtPath(state.venue ?? "stadium");
  return (
    <header className={awards ? "mr-header mr-compact" : "mr-header"}>
      <Title level="hero" as="h1">{awards ? "Match awards" : "Full Time"}</Title>
      {a && b && (
        <div className="mr-score" style={{ backgroundImage: `url(${venue}/card.webp)` }}>
          <span>{a.name}</span>
          <strong>
            <span>{state.score[a.id] ?? 0}</span>
            <span className="mr-divider"> : </span>
            <span>{state.score[b.id] ?? 0}</span>
          </strong>
          <span>{b.name}</span>
        </div>
      )}
      {note && <p className="mr-mint">{note}</p>}
    </header>
  );
}

export function Scorecard({ teams, state, summary, winnings }: {
  teams: Team[];
  state: GameState;
  summary: MatchStatsSummary;
  winnings: MatchWinnings | null;
}) {
  return (
    <>
      <div className="mr-outcome">
        <Title as="h2" level="card">{outcomeLabel(teams, state.score, state.result)}</Title>
        {!summary.progressionEnabled && <p>No SPP or MVP awards</p>}
      </div>
      {winnings && <WinningsPanel teams={teams} winnings={winnings} />}
      <StatsTables teams={teams} summary={summary} />
    </>
  );
}

function WinningsPanel({
  teams,
  winnings,
}: {
  teams: Team[];
  winnings: MatchWinnings;
}) {
  const attendance = teams.reduce(
    (total, team) => total + (winnings.fanFactors[team.id] ?? 0),
    0
  );
  return (
    <section
      data-testid="match-winnings"
      className="mt-3 rounded-hud border border-white/10 bg-black/20 p-3"
    >
      <Title level="section" as="h2">
        Winnings
      </Title>
      <p className="mt-1 text-hud-sm text-hud-dim">
        Fan Attendance {attendance} (
        {teams
          .map(
            (team) =>
              `${team.name} Fan Factor ${String(winnings.fanFactors[team.id] ?? 0)}`
          )
          .join(", ")}
        ). Each team earns half the Fan Attendance plus its own touchdowns, plus
        1 if none of its players was Stalling, times 10,000 gp.
      </p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {teams.map((team) => (
          <li
            key={team.id}
            data-testid={`match-winnings-${team.id}`}
            className="font-hud-label text-hud-lg font-bold"
          >
            {team.name}:{" "}
            {earnsWinnings(team) ? (
              <span className="text-hud-gold">
                +{(winnings.gold[team.id] ?? 0).toLocaleString("en-US")} gp to
                the Treasury
              </span>
            ) : (
              <span className="text-hud-dim">
                no winnings (Matched Play keeps no Treasury)
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const views = ["Player stats", "Injuries"] as const;

function StatsTables({ teams, summary }: {
  teams: Team[];
  summary: MatchStatsSummary;
}) {
  const id = useId();
  const narrow = useMediaQuery("(max-width: 599px)");
  const short = useMediaQuery("(min-width: 600px) and (max-height: 500px)");
  const [side, setSide] = useState(teams[0]?.id ?? "");
  const [view, setView] = useState<(typeof views)[number] | "">(summary.progressionEnabled ? views[0] : "");
  const injuries = teams.flatMap((team) => team.players.filter(injuryLabel));
  const visible = narrow ? teams.filter((team) => team.id === side) : teams;
  return (
    <>
      {narrow && (
        <HudTabs label="Team statistics" idBase={id} value={side} onChange={setSide}
          tabs={teams.map((team) => ({ id: team.id, label: team.name }))} />
      )}
      {short && (
        <div className="mt-2 flex gap-2">
          {views.map((label) => (
            <HudButton key={label} aria-pressed={view === label}
              onClick={() => { setView(view === label ? "" : label); }}>
              {label}{label === "Injuries" && ` · ${String(injuries.length)}`}
            </HudButton>
          ))}
        </div>
      )}
      <div className="mr-pair mr-stats" {...(narrow && {
        role: "tabpanel", id: id + "-panel", "aria-labelledby": hudTabId(id, side),
      })}>
        {visible.map((team) => (
          <section key={team.id}>
            {!narrow && (!short || view) && <Title level="section" as="h3">{team.name}</Title>}
            {(!short || view === "Player stats") && <PlayerStats team={team} summary={summary} />}
            {(!short || view === "Injuries") && <Injuries team={team} />}
          </section>
        ))}
      </div>
    </>
  );
}

function PlayerStats({ team, summary }: { team: Team; summary: MatchStatsSummary }) {
  const showSpp = summary.progressionEnabled;
  return (
    <table className="w-full tabular-nums">
      <thead>
        <tr className="text-left">
          <th>Player</th>
          <th>CMP</th>
          <th>TTM</th>
          <th>INT</th>
          <th>CAS</th>
          <th>TD</th>
          {showSpp && <th>MVP</th>}
          {showSpp && <th>SPP</th>}
        </tr>
      </thead>
      <tbody>
        {team.players.map((player) => {
          const stats = summary.players.find(
            (entry) => entry.playerId === player.id
          );
          if (!stats?.participated) return null;
          return (
            <tr
              key={player.id}
              className="border-t border-white/5 odd:bg-white/[0.02]"
            >
              <td className="py-1">{player.playerName}</td>
              <td>{stats.completions}</td>
              <td>{stats.superbThrows + stats.safeLandings}</td>
              <td>{stats.interceptions}</td>
              <td>{stats.casualties}</td>
              <td>{stats.touchdowns}</td>
              {showSpp && <td>{stats.mvps}</td>}
              {showSpp && (
                <td className="font-bold text-hud-gold">
                  +{stats.sppEarned}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Injuries({ team }: { team: Team }) {
  return (
    <div
      data-testid={`match-injuries-${team.id}`}
      className="mt-4 rounded-hud border border-hud-edge bg-black/20 p-3"
    >
      <Title level="row" as="h3">
        Injuries
      </Title>
      {team.players.some((player) => injuryLabel(player)) ? (
        <ul className="mt-1 space-y-1 text-hud-sm text-hud-bone">
          {team.players.map((player) => {
            const injury = injuryLabel(player);
            return injury ? (
              <li key={player.id}>
                {playerLabel(player)}: {injury}
              </li>
            ) : null;
          })}
        </ul>
      ) : (
        <p className="text-hud-sm text-hud-dim">No injuries</p>
      )}
    </div>
  );
}

interface LeaveProps {
  children?: ReactNode;
  canExit: boolean;
  savingTeams: boolean;
  error: string;
  confirmed: boolean;
  paysWinnings: boolean;
  leaveTo: string;
  exitLabel?: string | undefined;
  recordingPending: boolean;
  recordingError: string;
  onLeave: () => void;
  onRetryRecording: () => void;
}

function leaveLabel({
  savingTeams,
  error,
  confirmed,
  paysWinnings,
  leaveTo,
  exitLabel,
}: LeaveProps): string {
  if (savingTeams) return "Saving team...";
  if (error && confirmed) return "Retry saving team";
  if (paysWinnings) return "Manage team";
  if (exitLabel) return exitLabel;
  return leaveTo === "/" ? "Continue to Main Menu" : "Back to the competition";
}

export function LeaveControls(props: LeaveProps) {
  const {
    canExit,
    error,
    recordingPending,
    recordingError,
    onLeave,
    onRetryRecording,
  } = props;
  return (
    <footer>
      {recordingError && (
        <div role="alert">
          <p className="text-hud-bad-soft">
            The competition result could not be saved. {recordingError}
          </p>
          <HudButton className="mt-2" onClick={onRetryRecording}>
            Retry saving result
          </HudButton>
        </div>
      )}
      {error && <p role="alert" className="text-hud-bad-soft">{error}</p>}
      {recordingPending && !recordingError && <p>Saving the competition result and winnings...</p>}
      <div className="mr-actions">
        {props.children ?? (
          <HudButton onClick={onLeave} disabled={!canExit} variant="primary">
            {leaveLabel(props)}
          </HudButton>
        )}
      </div>
    </footer>
  );
}
