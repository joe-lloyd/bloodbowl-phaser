import { type Team } from "../../../types/Team";
import { Title } from "../componentWarehouse/HudTitle";
import { type MatchStatsSummary, sppValuesFor } from "../../../game/progression/MatchStats";
import { HudButton } from "../componentWarehouse/HudKit";
import { playerLabel } from "./turnSummary";

interface Props {
  team: Team;
  eligibleIds: string[];
  nominees: string[];
  mvpResult: { playerId: string; roll: number } | undefined;
  onToggleNominee: (playerId: string) => void;
  onRollMvp: () => void;
}

export function MvpAwardCard({
  team, eligibleIds, nominees, mvpResult, onToggleNominee, onRollMvp,
}: Props) {
  const count = Math.min(6, eligibleIds.length);
  const ready = nominees.length === count;
  const winner = team.players.find((player) => player.id === mvpResult?.playerId);
  return (
    <section className="mr-team mr-mvp" aria-label={team.name}>
      <header>
        <Title level="card" as="h2">{team.name}</Title>
        <strong className={ready ? "mr-mint" : "mr-gold"}>
          {nominees.length} of {count}
        </strong>
      </header>
      <div className="mr-nominees">
        {eligibleIds.map((id) => {
          const player = team.players.find((candidate) => candidate.id === id);
          if (!player) return null;
          const slot = nominees.indexOf(id);
          return (
            <button
              key={id}
              type="button"
              disabled={mvpResult !== undefined}
              aria-pressed={slot !== -1}
              onClick={() => { onToggleNominee(id); }}
            >
              {slot !== -1 && <span aria-label="Roll">{slot + 1}</span>}
              {playerLabel(player)}
            </button>
          );
        })}
      </div>
      {mvpResult ? (
        <p className="mr-awarded" role="status">
          {mvpResult.roll >= 1 && <>Rolled {mvpResult.roll} · </>}
          {winner && playerLabel(winner)} gains {sppValuesFor(team.rosterName).mvp} SPP
        </p>
      ) : (
        <HudButton variant="primary" onClick={onRollMvp} disabled={!ready}>
          Roll MVP D6
        </HudButton>
      )}
    </section>
  );
}

export function AwardedTouchdowns({
  team, summary, recipient, onChoose, onAssign,
}: {
  team: Team;
  summary: MatchStatsSummary;
  recipient: string | undefined;
  onChoose: (id: string) => void;
  onAssign: () => void;
}) {
  const points = sppValuesFor(team.rosterName).touchdown;
  const players = team.players.filter((player) => player.playerKind !== "star");
  return (
    <section className="mr-team" aria-label={team.name}>
      <header>
        <Title level="card" as="h2">{team.name}</Title>
        <strong className="mr-gold">{points} SPP each</strong>
      </header>
      <select
        aria-label={`${team.name} awarded touchdown recipient`}
        value={recipient ?? ""}
        onChange={(event) => { onChoose(event.target.value); }}
        className="hud-field w-full"
      >
        <option value="">Choose a player</option>
        {players.map((player) => (
          <option key={player.id} value={player.id}>{playerLabel(player)}</option>
        ))}
      </select>
      <HudButton disabled={!recipient} onClick={onAssign}>Assign touchdown</HudButton>
      <ul aria-live="polite">
        {players.map((player) => {
          const stats = summary.players.find((entry) => entry.playerId === player.id);
          const count = stats?.awardedTouchdownSpp ?? 0;
          return count > 0 && (
            <li className="mr-awarded" key={player.id}>
              {playerLabel(player)} · {count} TD · +{count * points} SPP
            </li>
          );
        })}
      </ul>
    </section>
  );
}
