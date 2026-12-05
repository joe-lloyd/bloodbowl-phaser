import { STAT_HEADERS } from "./statHeaders";
import { useNavigate } from "react-router-dom";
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
import { BloodBowlTable } from "../componentWarehouse/BloodBowlTable";
import { numToHex } from "../TeamManagement/TeamStatsOverview";
import { SkillList, StatCells } from "./AvailableHires";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { appearanceOf } from "../../../game/names/playerIdentity";
import { CLUB_ROSTER_SLOTS } from "../../../game/rules/club";
import { rosterSlotNumbers } from "../../../game/rules/rosterOrder";
import { DragGrip, PlayerBadges } from "./rosterParts";
import { RosterRowMenu } from "./RosterRowMenu";
import "./roster.css";

export interface TeamRosterProps {
  team: Team;
  onFirePlayer: (playerId: string) => void;
  onReorderPlayers: (sourceSlot: number, targetSlot: number) => void;

  onChooseVeteran?: ((playerId: string) => void) | undefined;

  onChooseTeamCaptain?: ((playerId: string) => void) | undefined;

  onOpenPlayer?: (playerId: string) => void;
}

function isRowControl(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest("button, a, input, select, textarea, [data-slide-grip]") !==
      null
  );
}

function notInTeamValueReason(team: Team, player: Player): string {
  if (isPendingRecruit(team, player.id)) return "Not hired yet";
  if (
    player.status === PlayerStatus.DEAD ||
    player.injuries.includes(InjuryType.DEAD)
  ) {
    return "Dead";
  }
  if (player.injuries.includes(InjuryType.MISS_NEXT_GAME)) {
    return "Misses the next game";
  }
  return "Injured";
}

function slotCount(team: Team): number {
  return team.club ? CLUB_ROSTER_SLOTS : 11;
}

function EmptySlot({ team, slot }: { team: Team; slot: number }) {
  if (!team.club || slot !== CLUB_ROSTER_SLOTS)
    return (
      <td colSpan={18} className="italic text-hud-mute">
        Empty slot
      </td>
    );
  return (
    <td colSpan={18} className="border border-dashed border-hud-gold/40 text-hud-dim">
      Extra player: hire anyone into this slot, then pick the squads they
      play for under Squads.
    </td>
  );
}

export function TeamRoster({
  team,
  onFirePlayer,
  onReorderPlayers,
  onChooseVeteran,
  onChooseTeamCaptain,
  onOpenPlayer,
}: TeamRosterProps) {
  const navigate = useNavigate();
  const openPlayer =
    onOpenPlayer ??
    ((playerId: string) => {
      void navigate(`/build-team/${team.id}/player/${playerId}`);
    });
  const slots = rosterSlotNumbers(team);
  const actions = {
    onOpenPlayer: openPlayer,
    onFirePlayer,
    onChooseVeteran,
    onChooseTeamCaptain,
  };
  const onMove = (from: number, to: number) => {
    const source = slots[from];
    const target = slots[to];
    if (source !== undefined && target !== undefined) onReorderPlayers(source, target);
  };

  return (
    <BloodBowlTable
      title={team.name.toUpperCase()}
      aside={`${String(team.players.length)} / ${String(slotCount(team))} players`}
      accent={{ color: numToHex(team.colors.primary) }}
      headers={[
        { label: "#", width: "40px", className: "num" },
        { label: "Name", width: "22%" },
        { label: "Position", width: "15%" },
        ...STAT_HEADERS,
        { label: "Skills", width: "15%" },
        { label: "SPP", className: "num" },
        { label: "Value", className: "num" },
        { label: "GP", className: "num" },
        { label: "TD", className: "num" },
        { label: "CMP", className: "num" },
        { label: "CAS", className: "num" },
        { label: "Kills", className: "num" },
        { label: "MVP", className: "num" },
        { label: "", width: "44px" },
        { label: "", width: "48px" },
      ]}
    >
      {slots.map((slotNumber, index) => {
        const player = team.players.find((p) => p.number === slotNumber);

        return (
          <tr
            key={slotNumber}
            data-slide-index={index}
            data-testid={`roster-row-${String(slotNumber)}`}
            className={
              player ? "cursor-pointer transition-colors hover:bg-white/5" : ""
            }
            title={player ? "Open player details" : undefined}
            onClick={(e) => {
              if (!player || isRowControl(e.target)) return;

              if (getSelection()?.toString()) return;
              openPlayer(player.id);
            }}
          >
            <td data-slot-number className="num select-none font-hud-label font-bold text-hud-mute">
              {slotNumber}
            </td>

            {player ? (
              <>
                <td className="text-hud-base">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <button
                      className="rounded-hud text-left font-hud-label font-bold uppercase tracking-[0.03em] text-hud-bone hover:text-hud-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hud-gold"
                      onClick={() => {
                        openPlayer(player.id);
                      }}
                      title="View player development page"
                    >
                      {player.playerName}
                    </button>
                    <PlayerBadges player={player} />
                  </div>
                </td>
                <td>
                  <span className="flex items-center gap-2 text-hud-sm text-hud-bone">
                    <PlayerPortrait
                      rosterName={team.rosterName}
                      positionName={player.positionName}
                      colors={team.colors}
                      appearance={appearanceOf(player, team.rosterName)}
                      size={40}
                    />
                    {player.positionName}
                  </span>
                </td>
                <StatCells stats={player.stats} />
                <td>
                  <SkillList skills={player.skills} />
                </td>
                <td
                  className={player.spp ? "num" : "num text-hud-mute"}
                  data-testid="player-spp"
                  title="Star Player Points"
                >
                  {player.spp}
                </td>
                <ValueCell team={team} player={player} />
                <CareerCells player={player} />
                <td className="!px-1">
                  <RosterRowMenu team={team} player={player} actions={actions} />
                </td>
                <td className="!pl-0 !pr-1.5">
                  <DragGrip name={player.playerName} target={{ index, onMove }} />
                </td>
              </>
            ) : (
              <EmptySlot team={team} slot={slotNumber} />
            )}
          </tr>
        );
      })}
      <tr data-testid="roster-value-total">
        <td colSpan={19} className="text-right text-hud-sm text-hud-mute">
          Players {formatGold(playersTeamValue(team))} + re-rolls &amp; staff{" "}
          {formatGold(staffTeamValue(team))} ={" "}
          <span className="font-hud-label font-bold text-hud-gold">
            TV {formatGold(calculateTeamValue(team))}
          </span>
        </td>
      </tr>
    </BloodBowlTable>
  );
}

const formatGold = (amount: number) => `${(amount / 1000).toFixed(0)}k`;

function ValueCell({ team, player }: { team: Team; player: Player }) {
  return (
    <td
      className="num font-hud-label font-bold text-hud-gold"
      data-testid="player-value"
    >
      {playsNextGame(team, player) ? (
        formatGold(playerValue(player))
      ) : (
        <span
          title={`${notInTeamValueReason(team, player)}: not counted in team value`}
        >
          <s className="text-hud-mute">{formatGold(playerValue(player))}</s>
          <span className="block whitespace-nowrap font-normal text-hud-sm text-hud-mute">
            Not in TV
          </span>
        </span>
      )}
    </td>
  );
}

function CareerCells({ player }: { player: Player }) {
  return (
    <>
      {[
        player.careerStats?.matches ?? 0,
        player.careerStats?.touchdowns ?? 0,
        player.careerStats?.completions ?? 0,
        player.careerStats?.casualties ?? 0,
        player.careerStats?.kills ?? 0,
        player.careerStats?.mvps ?? 0,
      ].map((value, statIndex) => (
        <td key={statIndex} className={value ? "num" : "num text-hud-mute"}>
          {value}
        </td>
      ))}
    </>
  );
}
