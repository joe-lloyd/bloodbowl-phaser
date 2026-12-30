import { type ReactNode, lazy } from "react";
import { RustGamePage } from "../../rust/RustGamePage";
import type { EventBus } from "../../services/EventBus";
import type { SeatedTeams } from "../../game/seating";
import type { CompetitionContext } from "../../competition/types";
import type { MatchSaveRepository } from "../../game/persistence/MatchSaveRepository";
import type { OnlineMatchMenuProps } from "../components/hud/GameHUD";

type GameMode = "normal" | "sandbox" | "playground";

export interface GamePageProps {
  eventBus: EventBus;
  mode?: GameMode;
  teams?: SeatedTeams;
  progressionEnabled?: boolean | undefined;
  competitionContext?: CompetitionContext | undefined;
  onlineMenu?: OnlineMatchMenuProps | undefined;
  resumed?: boolean;
  panel?: ReactNode;
  driveTask?: string;
  saveSlot?: MatchSaveRepository | undefined;
}

const RustLab = lazy(() => import("../../rust/RustLab"));

export function GamePage(props: GamePageProps) {
  if (props.mode === "sandbox" || props.mode === "playground")
    return <RustLab mode={props.mode} panel={props.panel} />;
  return <RustGamePage
    onlineMenu={props.onlineMenu}
    teams={props.teams}
    progressionEnabled={props.progressionEnabled}
    competitionContext={props.competitionContext}
    driveTask={props.driveTask}
    saveSlot={props.saveSlot}
  />;
}
