import type { MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { Team } from "../../../types/Team";
import type { Player } from "../../../types/Player";
import { appearanceOf } from "../../../game/names/playerIdentity";
import { CLUB_ROSTER_SLOTS } from "../../../game/rules/club";
import { rosterSlotNumbers } from "../../../game/rules/rosterOrder";
import { rosterSlotsFor } from "../../../game/rules/playerSlots";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { BloodBowlTable } from "../componentWarehouse/BloodBowlTable";
import { numToHex } from "../TeamManagement/TeamStatsOverview";
import { SkillList, StatCells } from "./AvailableHires";
import { RosterCards, type RosterViewProps } from "./RosterCards";
import { RosterRowMenu } from "./RosterRowMenu";
import { DragGrip, PlayerBadges, PlayerName, PlayerValue, RosterTotal } from "./rosterParts";
import { careerValues } from "./rosterValues";
import { STAT_HEADERS } from "./statHeaders";
import "./roster.css";

export interface TeamRosterProps {
  team: Team;
  onFirePlayer: (playerId: string) => void;
  onReorderPlayers: (sourceSlot: number, targetSlot: number) => void;

  onChooseVeteran?: ((playerId: string) => void) | undefined;

  onChooseTeamCaptain?: ((playerId: string) => void) | undefined;

  onOpenPlayer?: (playerId: string) => void;
}

const ROSTER_CARDS_QUERY = "(max-width: 639px)";

const EXTRA_SLOT =
  "Extra player: hire anyone into this slot, then pick the squads they play for under Squads.";

const HEADERS = [
  { label: "#", width: "40px", className: "num" },
  { label: "Name", width: "22%" },
  { label: "Position", width: "15%" },
  ...STAT_HEADERS,
  { label: "Skills", width: "15%" },
  { label: "SPP", className: "num" },
  { label: "Value", className: "num" },
  ...["GP", "TD", "CMP", "CAS", "Kills", "MVP"].map((label) => ({ label, className: "num" })),
  { label: "", width: "44px" },
  { label: "", width: "48px" },
];

function isRowControl(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest("button, a, input, select, textarea, [data-slide-grip]") !== null
  );
}

function PlayerCells({ view, player, index }: { view: RosterViewProps; player: Player; index: number }) {
  const { team } = view;
  return (
    <>
      <td className="text-hud-base">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <PlayerName player={player} onOpen={view.actions.onOpenPlayer} />
          <PlayerBadges player={player} />
        </div>
      </td>
      <td>
        <span className="flex items-center gap-2 text-hud-sm text-hud-bone">
          <PlayerPortrait rosterName={team.rosterName} positionName={player.positionName} colors={team.colors} appearance={appearanceOf(player, team.rosterName)} size={40} />
          {player.positionName}
        </span>
      </td>
      <StatCells stats={player.stats} />
      <td>
        <SkillList skills={player.skills} />
      </td>
      <td className={player.spp ? "num" : "num text-hud-mute"} data-testid="player-spp" title="Star Player Points">
        {player.spp}
      </td>
      <td className="num font-hud-label font-bold text-hud-gold" data-testid="player-value">
        <PlayerValue team={team} player={player} />
      </td>
      {careerValues(player).map(([label, value]) => (
        <td key={label} className={value ? "num" : "num text-hud-mute"}>
          {value}
        </td>
      ))}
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
    <BloodBowlTable title={team.name.toUpperCase()} aside={view.aside} accent={{ color: numToHex(team.colors.primary) }} headers={HEADERS}>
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
  const cards = useMediaQuery(ROSTER_CARDS_QUERY);
  const openPlayer =
    onOpenPlayer ??
    ((playerId: string) => {
      void navigate(`/build-team/${team.id}/player/${playerId}`);
    });
  const slots = rosterSlotNumbers(team);
  const view: RosterViewProps = {
    team,
    slots,
    aside: `${String(team.players.length)} / ${String(rosterSlotsFor(team))} players`,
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
