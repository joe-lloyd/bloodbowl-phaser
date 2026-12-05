import type { MouseEvent } from "react";
import type { Player } from "../../../types/Player";
import type { Team } from "../../../types/Team";
import { appearanceOf } from "../../../game/names/playerIdentity";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { Panel, PanelHeader } from "../componentWarehouse/HudKit";
import { numToHex } from "../TeamManagement/TeamStatsOverview";
import { RosterRowMenu, type RosterActions } from "./RosterRowMenu";
import { DragGrip, PlayerBadges, PlayerName, PlayerValue, RosterTotal } from "./rosterParts";
import { careerValues } from "./rosterValues";
import { CardHead, CardNumber, CareerLine, SkillList, StatBoxes } from "./playerCard";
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

function CardTop({ view, player, slot }: CardProps) {
  return (
    <CardHead
      lead={<CardNumber value={slot} />}
      portrait={<PlayerPortrait rosterName={view.team.rosterName} positionName={player.positionName} colors={view.team.colors} appearance={appearanceOf(player, view.team.rosterName)} size={40} />}
      title={
        <>
          <PlayerName player={player} onOpen={view.actions.onOpenPlayer} />
          <PlayerBadges player={player} />
        </>
      }
      sub={player.positionName}
      end={
        <>
          <span className="flex-none text-right font-hud-label text-hud-base font-bold text-hud-gold" data-testid="player-value">
            <PlayerValue team={view.team} player={player} />
          </span>
          <RosterRowMenu team={view.team} player={player} actions={view.actions} />
        </>
      }
    />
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
        <StatBoxes stats={player.stats} />
        <SkillList skills={player.skills} />
        <CareerLine numbers={[["SPP", player.spp], ...careerValues(player)]} />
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
      <CardNumber value={slot} />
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
