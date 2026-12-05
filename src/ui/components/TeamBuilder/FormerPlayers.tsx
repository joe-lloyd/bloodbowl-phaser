import { useState } from "react";
import type { FormerPlayer, HistoryLine } from "../../../game/rules/departures";
import { appearanceOf } from "../../../game/names/playerIdentity";
import type { DepartedPlayer, Team } from "../../../types/Team";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { Chip, HudButton, Panel, PanelHeader } from "../componentWarehouse/HudKit";
import { formatGold, numToHex } from "../TeamManagement/TeamStatsOverview";
import { CardHead, CardNumber, CareerLine } from "./playerCard";
import { careerValues } from "./rosterValues";

type Filter = "all" | DepartedPlayer["reason"];

const FILTERS: readonly { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "died", label: "Died" },
  { id: "fired", label: "Fired" },
];

const CARD = "grid gap-2 border-b border-white/[0.06] px-2.5 pb-3 pt-2.5 sm:border-r";
const NAME = "font-hud-label text-hud-base font-bold uppercase tracking-[0.03em] text-hud-dim";

const day = (at: number) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function howTheyWent(entry: DepartedPlayer): string {
  const when = entry.at === undefined ? "" : ` · ${day(entry.at)}`;
  if (entry.reason === "fired") {
    const refund = entry.refund ? ` · ${formatGold(entry.refund)} back` : "";
    return `Fired${when}${refund}`;
  }
  return `${entry.opponent ? `Killed vs ${entry.opponent}` : "Died"}${when}`;
}

function RecordedCard({ team, entry }: { team: Team; entry: DepartedPlayer }) {
  const { player } = entry;
  return (
    <div data-testid="former-player" className={CARD}>
      <CardHead
        lead={<CardNumber value={player.number} />}
        portrait={
          <span className="opacity-60 grayscale">
            <PlayerPortrait rosterName={team.rosterName} positionName={player.positionName} colors={team.colors} appearance={appearanceOf(player, team.rosterName)} size={40} />
          </span>
        }
        title={<span className={NAME}>{player.playerName}</span>}
        sub={player.positionName}
        end={entry.reason === "died" ? <Chip tone="blood">Died</Chip> : <Chip>Fired</Chip>}
      />
      <div className="text-hud-xs text-hud-dim">{howTheyWent(entry)}</div>
      <CareerLine numbers={[["SPP", player.spp], ...careerValues(player)]} />
    </div>
  );
}

function LeftCard({ name, number, at, opponent, history }: { name: string; number: number; at: number; opponent: string; history: HistoryLine }) {
  return (
    <div data-testid="former-player" className={CARD}>
      <CardHead
        lead={<CardNumber value={number} />}
        portrait={<span className="h-10 w-10 flex-none rounded-full border border-dashed border-hud-edge" />}
        title={<span className={NAME}>{name}</span>}
        sub={`Last played vs ${opponent} · ${day(at)}${history.injured ? " · was injured" : ""}`}
        end={<Chip tone="info">Left</Chip>}
      />
      <CareerLine numbers={[["TD", history.touchdowns], ["CAS", history.casualties], ["MVP", history.mvps]]} />
    </div>
  );
}

function FormerCard({ team, former }: { team: Team; former: FormerPlayer }) {
  if (former.kind === "recorded") return <RecordedCard team={team} entry={former.entry} />;
  return <LeftCard {...former} />;
}

function FilterBar({ value, onChange }: { value: Filter; onChange: (filter: Filter) => void }) {
  return (
    <div className="flex gap-2 px-3 pb-2" role="group" aria-label="Show">
      {FILTERS.map((choice) => (
        <HudButton
          key={choice.id}
          size="xs"
          aria-pressed={value === choice.id}
          variant={value === choice.id ? "selected" : "secondary"}
          onClick={() => {
            onChange(choice.id);
          }}
        >
          {choice.label}
        </HudButton>
      ))}
    </div>
  );
}

export function FormerPlayers({ team, former }: { team: Team; former: FormerPlayer[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const recorded = former.filter((item) => item.kind === "recorded" && (filter === "all" || item.entry.reason === filter));
  const left = filter === "all" ? former.filter((item) => item.kind === "left") : [];
  return (
    <Panel accent={{ color: numToHex(team.colors.primary) }} className="w-full">
      <PanelHeader as="h2" title={team.name.toUpperCase()} aside="Former players" className="px-4" />
      <FilterBar value={filter} onChange={setFilter} />
      <div data-testid="former-players" className="grid sm:grid-cols-2 xl:grid-cols-3">
        {recorded.map((item) => (
          <FormerCard key={item.id} team={team} former={item} />
        ))}
      </div>
      {left.length > 0 && (
        <>
          <div className="border-t border-hud-edge px-3 pb-1.5 pt-2.5 font-hud-label text-hud-xs font-bold uppercase tracking-[0.12em] text-hud-mute">
            From match history, before deaths and fires were recorded
          </div>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3">
            {left.map((item) => (
              <FormerCard key={item.id} team={team} former={item} />
            ))}
          </div>
        </>
      )}
    </Panel>
  );
}
