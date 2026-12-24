import type { Player } from "../../../types/Player";
import type { Team } from "../../../types/Team";
import { getRosterByRosterName } from "../../../data/RosterTemplates";
import { useEffect, useState } from "react";
import { type IEventBus } from "../../../services/EventBus";
import { GameEventNames } from "../../../types/events";
import { ServiceContainer } from "../../../services/ServiceContainer";
import { getActiveOnlineMatch } from "../../../network/OnlineMatch";
import { teamRerollsLeft } from "../../../game/teamRerolls";
import { kitOf } from "../../../game/presentation/kits";
import { GameConfig } from "../../../config/GameConfig";
import { activeLayout } from "../../../game/variants/activeMatch";
import { playOrderAfter, seatOf, type Rotation } from "../../../game/seating";
import { type ScoreView, SeatScoreBoard, type TeamRow } from "./SeatScoreBoard";

const SEATS = ["North", "East", "South", "West"] as const;

const hexColor = (color: number) => `#${color.toString(16).padStart(6, "0")}`;

function playOrder(rotation: Rotation, activeTeamId: string | null): string[] {
  const gs = ServiceContainer.getInstance().gameService;
  if (activeTeamId === null || gs.getTeams().length < 3) return [];
  const after = playOrderAfter(gs.getSeating(), activeTeamId, rotation);
  return [activeTeamId, ...after.slice(0, -1).map(({ id }) => id)];
}

function guest({ rosterName }: Team, { artRoster, artPosition, positionName }: Player) {
  if (artPosition) return getRosterByRosterName(rosterName).playerTemplates.every(p => p.positionName !== positionName);
  return artRoster !== undefined && artRoster !== rosterName;
}

function rosterLabel(team: Team) {
  return team.players.some(p => guest(team, p)) ? "Mixed" : team.rosterName;
}

function readScoreView(): ScoreView | null {
  if (!ServiceContainer.isInitialized()) return null;
  const gs = ServiceContainer.getInstance().gameService;
  const state = gs.getState();
  const online = getActiveOnlineMatch();
  const seated = gs.getTeams();
  const seatName = (id: string) =>
    seated.length === 4 ? SEATS[seatOf(gs.getSeating(), id).index] : null;
  const { spend } = state.turn;
  const rotation: Rotation = state.turn.isHalf2 ? -1 : 1;
  const rows = Object.keys(state.score)
    .map((teamId) => gs.getTeam(teamId))
    .filter((t): t is NonNullable<typeof t> => t != null)
    .map((team) => ({
      id: team.id,
      name: team.name,
      seat: seatName(team.id),
      roster: rosterLabel(team),
      color: hexColor(kitOf(seated, team.id).primary),
      score: state.score[team.id] ?? 0,
      points: state.points?.[team.id] ?? 0,
      turn: gs.getTurnNumber(team.id),
      rerolls: teamRerollsLeft(state, team),
      freeRerolls: state.driveEffects?.freeRerolls[team.id] ?? 0,
      bribes: state.bribes?.[team.id] ?? 0,
      blitzed: spend.blitzed.includes(team.id),
      fouled: spend.fouled.includes(team.id),
      coach: online?.coachName(team.id),
      isMe: online?.myTeamId === team.id,
    }));
  return {
    rows,
    half: state.turn.extraTime ? "ET" : state.turn.isHalf2 ? "2" : "1",
    activeTeamId: state.activeTeamId,
    rotation,
    order: playOrder(rotation, state.activeTeamId),
  };
}

const REFRESH_EVENTS = [
  GameEventNames.Touchdown,
  GameEventNames.TurnStarted,
  GameEventNames.PhaseChanged,
  GameEventNames.GameStateRestored,
  GameEventNames.TeamUpdated,
  GameEventNames.RerollUsed,
  GameEventNames.DriveEffectGranted,
  GameEventNames.DriveEffectExpired,
  GameEventNames.PointsAwarded,
  GameEventNames.TurnDataUpdated,

  GameEventNames.RefereeCall,
] as const;

export function ScoreBoard({
  eventBus,
  compact = false,
}: {
  eventBus: IEventBus;

  compact?: boolean;
}) {
  const [view, setView] = useState<ScoreView | null>(null);

  useEffect(() => {
    const refresh = () => {
      const next = readScoreView();
      if (next) setView(next);
    };

    refresh();
    for (const e of REFRESH_EVENTS) {
      eventBus.on(e, refresh);
    }
    return () => {
      for (const e of REFRESH_EVENTS) {
        eventBus.off(e, refresh);
      }
    };
  }, [eventBus]);

  if (!view) return null;
  const { rows, half, activeTeamId } = view;
  if (rows.length === 0) return null;
  if (activeLayout().frames.length !== 2)
    return <SeatScoreBoard view={view} compact={compact} />;

  return (
    <div
      data-testid="scoreboard"
      className="match-scoreboard grid pointer-events-auto animate-hud-in"
    >
      {rows[0] && (
        <ScoreSide row={rows[0]} active={rows[0].id === activeTeamId} compact={compact} />
      )}
      <div className="match-half flex flex-col items-center justify-center">
        <span className="hud-label">Half</span>
        <span className="font-hud-display leading-none text-hud-gold">{half}</span>
      </div>
      {rows.slice(1).map((row) => (
        <ScoreSide key={row.id} row={row} active={row.id === activeTeamId} compact={compact} mirrored />
      ))}
    </div>
  );
}

function ScoreSide({
  row, active, compact, mirrored = false,
}: {
  row: TeamRow;
  active: boolean;
  compact: boolean;
  mirrored?: boolean;
}) {
  return (
    <div
      aria-current={active}
      title={row.name}
      className={`match-score-side relative flex min-w-0 items-center ${mirrored ? "flex-row-reverse text-right" : ""}`}
      style={{
        [mirrored ? "borderRight" : "borderLeft"]: `4px solid ${row.color}`,
        backgroundImage: `linear-gradient(${String(mirrored ? 270 : 90)}deg, ${row.color}38, transparent 75%)`,
      }}
    >
      <div className="min-w-0 flex-1">
        <ScoreIdentity row={row} compact={compact} />
        <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${mirrored ? "flex-row-reverse" : ""}`}>
          {!compact && <TurnTicks turn={row.turn} />}
          <span data-testid={`rerolls-${row.id}`} className="match-rerolls font-hud-display leading-none">
            RR {row.rerolls}
            {row.freeRerolls > 0 ? ` +${String(row.freeRerolls)}` : ""}
            {row.bribes > 0 ? ` · Bribe ${String(row.bribes)}` : ""}
          </span>
        </div>
      </div>
      <span className="match-score-value font-hud-display leading-none text-white">
        {row.score}
      </span>
    </div>
  );
}

function ScoreIdentity({ row, compact }: { row: TeamRow; compact: boolean }) {
  return (
    <>
      <div className="truncate font-hud-label font-bold uppercase leading-tight tracking-wide">
        {row.name}
        {!compact && (
          <span className="font-hud-body text-hud-sm font-normal normal-case tracking-normal text-[#bbcfda]">
            {" "}({row.roster})
          </span>
        )}
      </div>
      {!compact && row.coach && (
        <span className="block truncate font-hud-body text-xs text-hud-gold">
          <span className="sr-only">Coach </span>
          {row.coach}{row.isMe && " (you)"}
        </span>
      )}
    </>
  );
}

function TurnTicks({ turn }: { turn: number }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="hud-label">Turn</span>
      <span className="font-hud-display text-hud-base leading-none">{turn}</span>
      <div className="match-turn-ticks flex gap-[3px]">
        {Array.from({ length: GameConfig.TURNS_PER_HALF }, (_, i) => (
          <span
            key={i}
            className={`h-2 w-2 -skew-x-12 border ${i < turn ? "border-[#71e2c6] bg-[#71e2c6]" : "border-[#55707f]"}`}
          />
        ))}
      </div>
    </div>
  );
}
