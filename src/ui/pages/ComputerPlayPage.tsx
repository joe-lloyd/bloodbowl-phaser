import { RustGamePage } from "../../rust/RustGamePage";
import type { EventBus } from "../../services/EventBus";
import type { CompetitionContext } from "../../competition/types";
import type { GameType } from "../../game/variants/gameTypes";
import type { Venue } from "../../game/variants/pitchLayouts";
import type { Difficulty } from "../../game/difficulty";
import type { Team } from "../../types/Team";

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

export function ComputerPlayPage(_props: { eventBus: EventBus }) {
  return <RustGamePage opponents="computer" />;
}
