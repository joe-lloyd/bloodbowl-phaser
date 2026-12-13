import type { MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { Team } from "../../../types/Team";
import type { Player } from "../../../types/Player";
import { appearanceOf } from "../../../game/names/playerIdentity";
import { CLUB_ROSTER_SLOTS } from "../../../game/rules/club";
import { rosterSlotNumbers } from "../../../game/rules/rosterOrder";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { rosterLabel } from "./rosterLabel";
import { BloodBowlTable } from "../componentWarehouse/BloodBowlTable";
import { RosterCards, type RosterViewProps } from "./RosterCards";
import { RosterRowMenu } from "./RosterRowMenu";
import { DragGrip, PlayerBadges, PlayerName, PlayerValue, RosterTotal } from "./rosterParts";
import { CareerLine, SkillList } from "./playerCard";
import { careerValues, skillOrigins } from "./rosterValues";
import { STAT_HEADERS, STAT_LABELS, statShifts, statValues } from "./statHeaders";
import { usePhoneCards } from "./usePhoneCards";
import "./roster.css";

export interface TeamRosterProps {
  team: Team;
  onFirePlayer: (playerId: string) => void;
  onReorderPlayers: (sourceSlot: number, targetSlot: number) => void;

  onChooseVeteran?: ((playerId: string) => void) | undefined;

  onChooseTeamCaptain?: ((playerId: string) => void) | undefined;

  onOpenPlayer?: (playerId: string) => void;
}

const EXTRA_SLOT =
  "Extra player: hire anyone into this slot, then pick the squads they play for under Squads.";

const HEADERS = [
  { label: "#", width: "40px", className: "num" },
  { label: "Player", width: "40%" },
  ...STAT_HEADERS,
  { label: "SPP", className: "num" },
  { label: "Value", className: "num" },
  { label: "", width: "44px" },
  { label: "", width: "48px" },
];

function isRowControl(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest("button, dialog, a, input, select, textarea, [data-slide-grip]") !== null
  );
}

function PlayerDetails({ player }: { player: Player }) {
  const { gained } = skillOrigins(player);
  const played = (player.careerStats?.matches ?? 0) > 0;
  return (
    <>
      {player.skills.length > 0 && <SkillList skills={player.skills} learned={gained} />}
      {played && <CareerLine numbers={careerValues(player)} />}
    </>
  );
}

function PlayerCells({ view, player, index }: { view: RosterViewProps; player: Player; index: number }) {
  const { team } = view;
  const shifts = statShifts(player.stats, player.baseStats);
  return (
    <>
      <td>
        <div className="mn-roster-who">
          <PlayerPortrait rosterName={team.rosterName} positionName={player.positionName} colors={team.colors} appearance={appearanceOf(player, team.rosterName)} size={64} />
          <div className="grid min-w-0 gap-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <PlayerName player={player} onOpen={view.actions.onOpenPlayer} />
              <PlayerBadges player={player} />
            </div>
            {rosterLabel(player).name !== player.positionName && (
              <span className="text-hud-sm text-hud-dim">{player.positionName}</span>
            )}
            <PlayerDetails player={player} />
          </div>
        </div>
      </td>
      {statValues(player.stats).map((value, stat) => (
        <td key={STAT_LABELS[stat]} className="num mn-stat" data-shift={shifts[stat]}>{value}</td>
      ))}
      <td className="num mn-spp" data-testid="player-spp" title="Star Player Points">
        {player.spp}
      </td>
      <td className="num font-hud-label font-bold text-hud-gold" data-testid="player-value">
        <PlayerValue team={team} player={player} />
      </td>
      <td className="!px-1">
        <RosterRowMenu team={team} player={player} actions={view.actions} />
      </td>
      <td className="!pl-0 !pr-1.5">
        <DragGrip name={player.playerName} target={{ index, onMove: view.onMove }} />
      </td>
    </>
  );
}

function EmptyCells({ view, slot }: { view: RosterViewProps; slot: number }) {
  const extra = view.emptyLabel(slot) === EXTRA_SLOT;
  return (
    <td colSpan={HEADERS.length - 1} className={extra ? "border border-dashed border-hud-gold/40 text-hud-dim" : "italic text-hud-mute"}>
      {view.emptyLabel(slot)}
    </td>
  );
}

function RosterTable(view: RosterViewProps) {
  const { team } = view;
  return (
    <BloodBowlTable headers={HEADERS} className="mn-roster-table">
      {view.slots.map((slot, index) => {
        const player = team.players.find((p) => p.number === slot);
        return (
          <tr
            key={slot}
            data-slide-index={index}
            data-testid={`roster-row-${String(slot)}`}
            className={player ? "cursor-pointer transition-colors hover:bg-white/5" : ""}
            title={player ? "Open player details" : undefined}
            onClick={(event) => {
              if (player) view.onRowClick(event, player);
            }}
          >
            <td data-slot-number className="num select-none font-hud-label font-bold text-hud-mute">
              {slot}
            </td>
            {player ? <PlayerCells view={view} player={player} index={index} /> : <EmptyCells view={view} slot={slot} />}
          </tr>
        );
      })}
      <tr data-testid="roster-value-total">
        <td colSpan={HEADERS.length} className="text-right text-hud-sm text-hud-mute">
          <RosterTotal team={team} />
        </td>
      </tr>
    </BloodBowlTable>
  );
}

export function TeamRoster({ team, onFirePlayer, onReorderPlayers, onChooseVeteran, onChooseTeamCaptain, onOpenPlayer }: TeamRosterProps) {
  const navigate = useNavigate();
  const cards = usePhoneCards();
  const openPlayer =
    onOpenPlayer ??
    ((playerId: string) => {
      void navigate(`/build-team/${team.id}/player/${playerId}`);
    });
  const slots = rosterSlotNumbers(team);
  const view: RosterViewProps = {
    team,
    slots,
    actions: { onOpenPlayer: openPlayer, onFirePlayer, onChooseVeteran, onChooseTeamCaptain },
    onMove: (from, to) => {
      const source = slots[from];
      const target = slots[to];
      if (source !== undefined && target !== undefined) onReorderPlayers(source, target);
    },
    onRowClick: (event: MouseEvent, player: Player) => {
      if (isRowControl(event.target) || getSelection()?.toString()) return;
      openPlayer(player.id);
    },
    emptyLabel: (slot) => (team.club && slot === CLUB_ROSTER_SLOTS ? EXTRA_SLOT : "Empty slot"),
  };
  return cards ? <RosterCards {...view} /> : <RosterTable {...view} />;
}
