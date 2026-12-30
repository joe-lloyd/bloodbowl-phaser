import { type ScriptedDrive, turnsAtKickoff } from "../game/persistence/scriptedDrive";
import { MatchStats } from "../game/progression/MatchStats";
import type { SeatedTeams } from "../game/seating";
import { createMatchSave } from "../headless/serialization";
import { EventBus } from "../services/EventBus";
import { RNGService } from "../services/rng/RNGService";
import type { RustMatchStart } from "./RustMatch";

export function scriptedMatch(teams: SeatedTeams, opening: ScriptedDrive): RustMatchStart {
  const { state, kicking } = opening;
  const rng = new RNGService(Math.floor(Math.random() * 2 ** 31));
  const stats = new MatchStats(new EventBus(), teams);
  const save = createMatchSave({
    state,
    teams,
    drive: { kickingTeamId: kicking, receivingTeamId: state.turn.teamId },
    rng: rng.captureState(),
    matchStats: stats.captureState(),
    turnManager: turnsAtKickoff(opening),
  });
  return {
    teams,
    save,
    scriptedState: state,
    computer: { humanTeamId: teams[0].id, difficulty: "standard" },
  };
}
