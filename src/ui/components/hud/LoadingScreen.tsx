import { useEffect, useState } from "react";
import { type IEventBus } from "../../../services/EventBus";
import { GameEventNames } from "../../../types/events";
import { MATCH_STYLE } from "../../../game/presentation/matchStyle";
import { type Team } from "../../../types/Team";
import { matchKits } from "../../../game/presentation/kits";
import { type SeatedTeams } from "../../../game/seating";
import { TeamLineup } from "../common/TeamLineup";
import "./matchOpening.css";

interface LoadingScreenProps {
  eventBus: IEventBus;
  teams?: SeatedTeams;
}

const FADE_MS = 300;

const css = (color: number) => `#${color.toString(16).padStart(6, "0")}`;

export function LoadingScreen({ eventBus, teams }: LoadingScreenProps) {
  const [progress, setProgress] = useState(0);
  const [gone, setGone] = useState(false);
  const kits = matchKits((teams ?? []).map(({ colors }) => colors));
  const kitted = (teams ?? []).map((team, index) => ({
    ...team,
    colors: kits[index] ?? team.colors,
  }));

  useEffect(() => {
    const onProgress = ({ progress: p }: { progress: number }) => {
      setProgress((prev) => Math.max(prev, p));
    };
    eventBus.on(GameEventNames.UI_LoadProgress, onProgress);
    return () => {
      eventBus.off(GameEventNames.UI_LoadProgress, onProgress);
    };
  }, [eventBus]);

  const done = progress >= 1;
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => {
      setGone(true);
    }, FADE_MS);
    return () => {
      clearTimeout(t);
    };
  }, [done]);

  if (gone) return null;
  return (
    <LoadingScreenView done={done} teams={kitted} progress={progress} />
  );
}

interface LoadingScreenViewProps {
  done: boolean;
  teams: readonly Team[];
  progress: number;
}
function LoadingScreenView({ done, teams, progress }: LoadingScreenViewProps) {
  return (
    <div
      data-testid="match-loading"
      className={`fixed inset-0 z-[2000] match-loading flex flex-col items-center justify-center bg-cover bg-center transition-opacity delay-100 duration-200 ${
        done ? "opacity-0" : "opacity-100"
      }`}
      style={{
        backgroundColor: css(MATCH_STYLE.background),
        backgroundImage: `linear-gradient(#04131c9c, #040a10ea), url(${MATCH_STYLE.stadiumPath}/preview.webp)`,
      }}
    >
      {teams.length > 0 && (
        <div className="loading-teams" data-sides={teams.length}>
          {teams.map((team, index) => (
            <div key={team.id} className="loading-side">
              <TeamLineup team={team} flip={index % 2 === 1} />
              <span>{team.name}</span>
            </div>
          ))}
          {teams.length === 2 && <strong>VS</strong>}
        </div>
      )}
      <div className="loading-track">
        <progress value={progress || undefined} max={1} aria-label="Loading match" />
        <p>{done ? "Kick-off" : "Filling the stands…"}</p>
      </div>
    </div>
  );
}
