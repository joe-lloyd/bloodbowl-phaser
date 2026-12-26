import type { MouseEvent, ReactNode } from "react";
import type { Player } from "../../../types/Player";
import type { Team } from "../../../types/Team";
import { appearanceOf } from "../../../game/names/playerIdentity";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { rosterLabel } from "./rosterLabel";
import { Panel, PanelHeader } from "../componentWarehouse/HudKit";
import { RosterRowMenu, type RosterActions } from "./RosterRowMenu";
import { DragGrip, PlayerBadges, PlayerName, PlayerValue, RosterTotal } from "./rosterParts";
import { CardNumber, SkillList } from "./playerCard";
import { skillOrigins } from "./rosterValues";
import { STAT_LABELS, statValues } from "./statHeaders";
import type { SlideTarget } from "./slideDrag";

export interface RosterViewProps {
  team: Team;
  slots: number[];
  legend: ReactNode;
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

function PlayerCard({ view, player, slot, index }: CardProps) {
  const { team } = view;
  return (
    <div
      data-slide-index={index}
      data-testid={`roster-row-${String(slot)}`}
      className="mn-roster-player"
      onClick={(event) => {
        view.onRowClick(event, player);
      }}
    >
      <div className="mn-roster-person">
        <PlayerPortrait rosterName={team.rosterName} positionName={player.positionName} colors={team.colors} appearance={appearanceOf(player, team.rosterName)} size={36} />
        <div>
          <div className="flex flex-wrap items-center gap-x-1.5">
            <span data-slot-number>{slot}</span>
            <PlayerName player={player} onOpen={view.actions.onOpenPlayer} />
            <strong className="mn-spp text-hud-sm">{player.spp} SPP</strong>
            <PlayerBadges player={player} />
            <span className="font-hud-label font-bold text-hud-gold"><PlayerValue team={team} player={player} /></span>
          </div>
          {rosterLabel(player).name !== player.positionName && (
            <div className="text-hud-sm text-hud-dim">{player.positionName}</div>
          )}
        </div>
      </div>
      <RosterRowMenu team={team} player={player} actions={view.actions} />
      <DragGrip name={player.playerName} target={{ index, onMove: view.onMove }} />
      <div className="col-span-full px-1"><SkillList skills={player.skills} learned={skillOrigins(player).gained} /></div>
      <div className="mn-roster-attributes">
        {statValues(player.stats).map((value, stat) => (
          <span key={stat}>{STAT_LABELS[stat]} <b>{value}</b></span>
        ))}
      </div>
    </div>
  );
}

function EmptyCard({ view, slot, index }: { view: RosterViewProps; slot: number; index: number }) {
  return (
    <div data-slide-index={index} data-vacant={!view.team.club || undefined} data-testid={`roster-row-${String(slot)}`} className="flex items-center gap-2 border-b border-white/[0.06] bg-hud-slab px-2 py-3.5">
      <CardNumber value={slot} />
      <span className="italic text-hud-mute">{view.emptyLabel(slot)}</span>
    </div>
  );
}

export function RosterCards(view: RosterViewProps) {
  const { team } = view;
  return (
    <Panel className="w-full">
      <PanelHeader title="Players" as="h2" aside={view.legend} />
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
