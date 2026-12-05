import { useEffect, useState } from "react";
import { findCompetitionById } from "../../../competition/repository";
import { refreshEntrantDisplays } from "../../../competition/teamRefs";
import {
  currentRound,
  lastRound,
  teamNextMatch,
} from "../../../competition/summary";
import type { CompetitionDoc } from "../../../competition/types";
import type { Team } from "../../../types/Team";
import { CompetitionBanner, UpNext } from "./CompetitionPoster";

type Load =
  | { id: string; competition: CompetitionDoc | null }
  | null;

function useActiveCompetition(id: string | undefined): CompetitionDoc | null {
  const [load, setLoad] = useState<Load>(null);
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void findCompetitionById(id)
      .catch((error: unknown) => {
        console.warn("[competition] could not load the team's competition", error);
        return null;
      })
      .then((competition) => {
        if (cancelled) return;
        setLoad({
          id,
          competition: competition && refreshEntrantDisplays(competition),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);
  return load && load.id === id ? load.competition : null;
}

function roundLabel(competition: CompetitionDoc): string {
  const kind = competition.type === "league" ? "League" : "Cup";
  if (competition.status === "draft") return `${kind} · Sign-ups open`;
  const round = currentRound(competition);
  if (round === null) return kind;
  return `${kind} · Round ${String(round)} of ${String(lastRound(competition))}`;
}

export function TeamCompetitionBanner({
  team,
  onOpen,
}: {
  team: Team;
  onOpen: (path: string) => void;
}) {
  const competition = useActiveCompetition(
    team.computerCoached ? undefined : team.activeCompetitionId
  );
  if (!competition || competition.status === "complete") return null;
  const match = teamNextMatch(competition, team.id);
  if (match) return <UpNext match={match} onOpen={onOpen} />;
  return (
    <CompetitionBanner
      competition={competition}
      label={roundLabel(competition)}
      title={competition.name}
      go="Open"
      onOpen={onOpen}
    />
  );
}
