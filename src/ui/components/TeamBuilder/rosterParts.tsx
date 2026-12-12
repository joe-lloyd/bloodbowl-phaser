import type { KeyboardEvent, PointerEvent } from "react";
import {
  calculateTeamValue,
  isPendingRecruit,
  playerValue,
  playersTeamValue,
  playsNextGame,
  staffTeamValue,
  type Team,
} from "../../../types/Team";
import { InjuryType, type Player, PlayerStatus } from "../../../types/Player";
import { canAdvance, mustAdvance } from "../../../game/progression/progression";
import { rosterLabel } from "./rosterLabel";
import { Chip } from "../componentWarehouse/HudKit";
import { slideByKey, startSlide, type SlideTarget } from "./slideDrag";
import { formatGold } from "../TeamManagement/TeamStatsOverview";

function notInTeamValueReason(team: Team, player: Player): string {
  if (isPendingRecruit(team, player.id)) return "Not hired yet";
  if (player.status === PlayerStatus.DEAD || player.injuries.includes(InjuryType.DEAD))
    return "Dead";
  if (player.injuries.includes(InjuryType.MISS_NEXT_GAME)) return "Misses the next game";
  return "Injured";
}

export function PlayerValue({ team, player }: { team: Team; player: Player }) {
  const value = formatGold(playerValue(player));
  if (playsNextGame(team, player)) return <>{value}</>;
  return (
    <span title={`${notInTeamValueReason(team, player)}: not counted in team value`}>
      <s className="text-hud-mute">{value}</s>
      <span className="block whitespace-nowrap font-normal text-hud-sm text-hud-mute">
        Not in TV
      </span>
    </span>
  );
}

function AdvanceChip({ player }: { player: Player }) {
  if (mustAdvance(player))
    return (
      <Chip tone="blood" title="Must advance before another match">
        Must advance
      </Chip>
    );
  return canAdvance(player) ? <Chip tone="gold">Can advance</Chip> : null;
}

export function PlayerBadges({ player }: { player: Player }) {
  return (
    <>
      <AdvanceChip player={player} />
      {player.veteran && (
        <span data-testid="veteran-badge">
          <Chip
            tone="info"
            title="MA -1. Once per game: re-roll a failed pick-up, catch or Pass Action roll, or block dice that would Knock this player Down."
          >
            Veteran
          </Chip>
        </span>
      )}
      {player.teamCaptain && (
        <span data-testid="team-captain-badge">
          <Chip
            tone="gold"
            title="Pro, at no extra cost. While on the pitch, each Team Re-roll used rolls a D6: on a 6 it is free. Must be set up if able."
          >
            Captain
          </Chip>
        </span>
      )}
    </>
  );
}

export function DragGrip({ name, target }: { name: string; target: SlideTarget }) {
  return (
    <button
      type="button"
      data-slide-grip
      data-testid="drag-handle"
      aria-label={`Move ${name}: drag, or use the arrow keys`}
      title="Drag to reorder"
      className="grid h-11 w-10 cursor-grab touch-none place-items-center rounded-hud text-hud-mute transition-colors hover:bg-hud-gold/10 hover:text-hud-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hud-gold active:cursor-grabbing"
      onPointerDown={(event: PointerEvent<HTMLElement>) => {
        startSlide(event, target);
      }}
      onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
        slideByKey(event, target);
      }}
    >
      <svg width="14" height="20" viewBox="0 0 14 20" fill="currentColor" aria-hidden>
        {[4, 10, 16].map((cy) => (
          <g key={cy}>
            <circle cx="4" cy={cy} r="1.8" />
            <circle cx="10" cy={cy} r="1.8" />
          </g>
        ))}
      </svg>
    </button>
  );
}

export function PlayerName({ player, onOpen }: { player: Player; onOpen: (playerId: string) => void }) {
  const { name, numbered } = rosterLabel(player);
  return (
    <button
      type="button"
      className="rounded-hud text-left [overflow-wrap:anywhere] font-hud-label font-bold uppercase tracking-[0.03em] text-hud-bone hover:text-hud-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hud-gold"
      aria-label={numbered}
      title="View player development page"
      onClick={() => {
        onOpen(player.id);
      }}
    >
      {name}
    </button>
  );
}

export function RosterTotal({ team }: { team: Team }) {
  return (
    <>
      Players {formatGold(playersTeamValue(team))} + re-rolls &amp; staff{" "}
      {formatGold(staffTeamValue(team))} ={" "}
      <span className="font-hud-label font-bold text-hud-gold">
        TV {formatGold(calculateTeamValue(team))}
      </span>
    </>
  );
}
