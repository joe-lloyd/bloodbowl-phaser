import { RustGamePage } from "../../rust/RustGamePage";
import { usesRustEngine } from "../../rust/engineSwitch";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { EventBus } from "../../services/EventBus";
import { type Team } from "../../types/Team";
import { GamePage } from "./GamePage";
import {
  type OnlineMatch,
  setActiveOnlineMatch,
} from "../../network/OnlineMatch";
import { createComputerMatch } from "../../network/ComputerMatch";
import {
  DIFFICULTIES,
  type Difficulty,
  coachFor,
} from "../../simulation/ai/difficulty";
import { HudButton, Notice } from "../components/componentWarehouse/HudKit";
import { readMatchSave } from "../../game/persistence/MatchSaveRepository";
import { restoreMatchSave } from "../../headless/serialization";
import { type CompetitionContext } from "../../competition/types";
import type { GameType } from "../../game/variants/gameTypes";
import type { Venue } from "../../game/variants/pitchLayouts";

export interface ComputerPlayState {
  team1: Team;
  team2: Team;

  computerTeamId: string;
  difficulty?: Difficulty;
  progressionEnabled?: boolean;

  competitionContext?: CompetitionContext;

  gameType?: GameType;

  venue?: Venue;
}

function difficultyOf(id: string | undefined): Difficulty {
  return DIFFICULTIES.find((level) => level.id === id)?.id ?? "standard";
}

const humanAgainst = (teams: readonly Team[], computerTeamId: string) =>
  teams.find(({ id }) => id !== computerTeamId)?.id ?? computerTeamId;

function startFrom(state: ComputerPlayState | null) {
  const save = readMatchSave();
  const computer = save?.computer;
  if (save && computer && "computerTeamId" in computer) {
    const difficulty = difficultyOf(computer.difficulty);
    const competitionContext = save.competition;
    return {
      resumed: true,
      progressionEnabled: save.matchStats.progressionEnabled,
      competitionContext,
      options: (eventBus: EventBus) => {
        const restored = restoreMatchSave(save);
        return {
          eventBus,
          teams: restored.teams,
          humanTeamId: humanAgainst(restored.teams, computer.computerTeamId),
          coach: coachFor(difficulty),
          resume: restored,
          autosave: { difficulty },
          ...(competitionContext !== undefined && { competitionContext }),
        };
      },
    };
  }
  if (!state) return null;
  const difficulty = difficultyOf(state.difficulty);
  return {
    resumed: false,
    progressionEnabled: state.progressionEnabled,
    competitionContext: state.competitionContext,
    options: (eventBus: EventBus) => ({
      eventBus,
      teams: [structuredClone(state.team1), structuredClone(state.team2)] as const,
      humanTeamId: humanAgainst([state.team1, state.team2], state.computerTeamId),
      coach: coachFor(difficulty),
      ...(state.progressionEnabled !== undefined && { progressionEnabled: state.progressionEnabled }),
      autosave: { difficulty },
      ...(state.competitionContext !== undefined && { competitionContext: state.competitionContext }),
      ...(state.gameType !== undefined && { gameType: state.gameType }),
      ...(state.venue !== undefined && { venue: state.venue }),
    }),
  };
}

export function ComputerPlayPage(props: { eventBus: EventBus }) {
  if (usesRustEngine()) return <RustGamePage opponents="computer" />;
  return <PhaserComputerMatch {...props} />;
}

function PhaserComputerMatch({ eventBus }: { eventBus: EventBus }) {
  const location = useLocation();
  const navigate = useNavigate();

  const [start] = useState(() =>
    startFrom(location.state as ComputerPlayState | null)
  );
  const [match, setMatch] = useState<OnlineMatch | null>(null);

  useEffect(() => {
    if (!start) return;
    const created = createComputerMatch(start.options(eventBus));
    setActiveOnlineMatch(created);
    setMatch(created);
    return () => {
      created.close();
      setActiveOnlineMatch(null);
    };
  }, [eventBus]);

  if (!start) {
    return (
      <div className="hud-page flex h-full w-full flex-col items-center justify-center gap-4 px-6">
        <Notice tone="bad" role="alert" className="w-full max-w-md">
          Pick two teams to play the computer.
        </Notice>
        <HudButton variant="ghost" onClick={() => navigate("/select-team")}>
          Choose teams
        </HudButton>
      </div>
    );
  }
  if (!match) return null;

  return (
    <div className="w-full h-full relative">
      <GamePage
        eventBus={eventBus}
        mode="normal"
        teams={match.teams}
        progressionEnabled={start.progressionEnabled}
        competitionContext={start.competitionContext}
        resumed={start.resumed}
      />
    </div>
  );
}
