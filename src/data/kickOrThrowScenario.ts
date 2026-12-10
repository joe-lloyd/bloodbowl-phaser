import { SkillType } from "../types/Skills";
import { type Scenario } from "../types/Scenario";
import { GamePhase, SubPhase } from "../types/GameState";
import { RosterName } from "../types/Team";

export const KICK_OR_THROW: Scenario = {
  id: "kick-or-throw-team-mate",
  name: "Kick or Throw Team-mate",
  description:
    "The Ogre at (8, 5) can throw or kick the Gnoblar beside him. The menu offers both, and the plan names the one you picked.",
  setup: {
    team1Roster: RosterName.OGRE,
    team1Placements: [
      { playerIndex: 0, x: 8, y: 5, skills: [SkillType.KICK_TEAM_MATE] },
      { playerIndex: 3, x: 9, y: 5 },
    ],
    team2Placements: [{ playerIndex: 0, x: 18, y: 9 }],
    ballPosition: { x: 18, y: 2 },
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
  },
};
