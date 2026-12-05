import { useState } from "react";
import type { Team } from "../../../types/Team";
import { type FormerPlayer, formerPlayers } from "../../../game/rules/departures";
import { TeamRoster, type TeamRosterProps } from "../TeamBuilder/TeamRoster";
import { FormerPlayers } from "../TeamBuilder/FormerPlayers";
import { HudButton } from "../componentWarehouse/HudKit";
import { SquadGrid } from "./SquadGrid";

type View = "players" | "squads" | "gone";

type PanelProps = TeamRosterProps & { onSquadsChange: (team: Team) => void };

function viewsFor(team: Team, gone: number): { id: View; label: string }[] {
  return [
    { id: "players", label: "Players" },
    ...(team.club ? [{ id: "squads" as const, label: "Squads" }] : []),
    ...(gone > 0 ? [{ id: "gone" as const, label: `Gone ${String(gone)}` }] : []),
  ];
}

function ViewBody({ view, props, former }: { view: View; props: PanelProps; former: FormerPlayer[] }) {
  const { onSquadsChange, ...roster } = props;
  if (view === "squads") return <SquadGrid team={roster.team} onChange={onSquadsChange} />;
  if (view === "gone") return <FormerPlayers team={roster.team} former={former} />;
  return <TeamRoster {...roster} />;
}

export function RosterPanel(props: PanelProps) {
  const [view, setView] = useState<View>("players");
  const former = formerPlayers(props.team);
  const views = viewsFor(props.team, former.length);
  const shown = views.some((choice) => choice.id === view) ? view : "players";
  if (views.length === 1) return <ViewBody view="players" props={props} former={former} />;
  return (
    <>
      <div role="tablist" aria-label="Roster view" className="mb-3 flex gap-2">
        {views.map((choice) => (
          <HudButton
            key={choice.id}
            role="tab"
            size="sm"
            aria-selected={shown === choice.id}
            variant={shown === choice.id ? "selected" : "secondary"}
            onClick={() => {
              setView(choice.id);
            }}
          >
            {choice.label}
          </HudButton>
        ))}
      </div>
      <ViewBody view={shown} props={props} former={former} />
    </>
  );
}
