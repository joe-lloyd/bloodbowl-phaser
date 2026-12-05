import type { MouseEvent } from "react";
import type { Player } from "../../../types/Player";
import type { Team } from "../../../types/Team";
import { appearanceOf } from "../../../game/names/playerIdentity";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { Panel, PanelHeader } from "../componentWarehouse/HudKit";
import { numToHex } from "../TeamManagement/TeamStatsOverview";
import { SkillList } from "./AvailableHires";
import { RosterRowMenu, type RosterActions } from "./RosterRowMenu";
import { DragGrip, PlayerBadges, PlayerName, PlayerValue, RosterTotal } from "./rosterParts";
import { careerValues } from "./rosterValues";
import { STAT_LABELS, statValues } from "./statHeaders";
import type { SlideTarget } from "./slideDrag";

export interface RosterViewProps {
  team: Team;
  slots: number[];
  aside: string;
  actions: RosterActions;
  onMove: SlideTarget["onMove"];
  onRowClick: (event: MouseEvent, player: Player) => void;
  emptyLabel: (slot: number) => string;
}

interface CardProps {
  view: RosterViewProps;
  player: Player;
  slot: number;
  index: number;
}

function StatBoxes({ player }: { player: Player }) {
  const values = statValues(player.stats);
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {STAT_LABELS.map((label, index) => (
        <span key={label} className="grid justify-items-center rounded-[2px] border border-hud-edge bg-black/25 pb-1 pt-0.5 font-hud-label text-hud-base font-bold leading-[18px] text-hud-bone">
          <span className="text-hud-2xs tracking-[0.12em] text-hud-dim">{label}</span>
          {values[index]}
        </span>
      ))}
    </div>
  );
}

function CareerLine({ player }: { player: Player }) {
  const numbers: [string, number][] = [["SPP", player.spp], ...careerValues(player)];
  return (
    <div className="flex flex-wrap gap-x-3.5 gap-y-1 font-hud-label text-hud-xs font-semibold uppercase tracking-[0.06em] text-hud-dim">
      {numbers.map(([label, value]) => (
        <span key={label}>
          {label}
          <b className={value ? "ml-1 text-hud-bone" : "ml-1 text-hud-mute"}>{value}</b>
        </span>
      ))}
    </div>
  );
}

function CardTop({ view, player, slot }: CardProps) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span data-slot-number className="w-6 flex-none text-center font-hud-display text-hud-xl text-hud-dim">
        {slot}
      </span>
      <PlayerPortrait rosterName={view.team.rosterName} positionName={player.positionName} colors={view.team.colors} appearance={appearanceOf(player, view.team.rosterName)} size={40} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <PlayerName player={player} onOpen={view.actions.onOpenPlayer} />
          <PlayerBadges player={player} />
        </div>
        <div className="text-hud-xs text-hud-dim">{player.positionName}</div>
      </div>
      <span className="flex-none text-right font-hud-label text-hud-base font-bold text-hud-gold" data-testid="player-value">
        <PlayerValue team={view.team} player={player} />
      </span>
      <RosterRowMenu team={view.team} player={player} actions={view.actions} />
    </div>
  );
}

function PlayerCard(props: CardProps) {
  const { view, player, slot, index } = props;
  return (
    <div
      data-slide-index={index}
      data-testid={`roster-row-${String(slot)}`}
      className="grid cursor-pointer grid-cols-[minmax(0,1fr)_40px] border-b border-white/[0.06] bg-hud-slab transition-colors hover:bg-white/[0.03]"
      title="Open player details"
      onClick={(event) => {
        view.onRowClick(event, player);
      }}
    >
      <div className="grid min-w-0 gap-2 py-2.5 pl-2 pr-1">
        <CardTop {...props} />
        <StatBoxes player={player} />
        <SkillList skills={player.skills} />
        <CareerLine player={player} />
      </div>
      <div className="flex items-center justify-center border-l border-white/5">
        <DragGrip name={player.playerName} target={{ index, onMove: view.onMove }} />
      </div>
    </div>
  );
}

function EmptyCard({ view, slot, index }: { view: RosterViewProps; slot: number; index: number }) {
  return (
    <div data-slide-index={index} data-testid={`roster-row-${String(slot)}`} className="flex items-center gap-2 border-b border-white/[0.06] bg-hud-slab px-2 py-3.5">
      <span data-slot-number className="w-6 flex-none text-center font-hud-display text-hud-xl text-hud-dim">
        {slot}
      </span>
      <span className="italic text-hud-mute">{view.emptyLabel(slot)}</span>
    </div>
  );
}

export function RosterCards(view: RosterViewProps) {
  const { team } = view;
  return (
    <Panel accent={{ color: numToHex(team.colors.primary) }} className="w-full">
      <PanelHeader as="h2" title={team.name.toUpperCase()} aside={view.aside} className="px-4" />
      <div data-slide-list data-testid="roster-cards">
        {view.slots.map((slot, index) => {
          const player = team.players.find((p) => p.number === slot);
          return player ? (
            <PlayerCard key={slot} view={view} player={player} slot={slot} index={index} />
          ) : (
            <EmptyCard key={slot} view={view} slot={slot} index={index} />
          );
        })}
        <div data-testid="roster-value-total" className="px-3 py-3 text-right text-hud-sm text-hud-mute">
          <RosterTotal team={team} />
        </div>
      </div>
    </Panel>
  );
}
