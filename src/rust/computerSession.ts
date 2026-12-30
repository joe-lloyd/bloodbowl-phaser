import { kickoffTurnOf } from "../game/kickoff/kickRecord";
import { possessive } from "../game/managers/TurnManager";
import type { HeadlessCommand } from "../headless/protocol";
import type { OnlineMatch } from "../network/OnlineMatch";
import type { Difficulty } from "../simulation/ai/difficulty";
import { GamePhase } from "../types/GameState";
import { ComputerSide } from "./ComputerSide";
import type { HostEventBus } from "./HostEventBus";
import { ownsDecision } from "./ownership";
import type { RustMatch } from "./RustMatch";
import { executeOn } from "./RustGameService";

const COMPUTER_NAME = "Computer";
const nothing = () => undefined;

function waitingLabel({ mirror }: RustMatch, computerTeamId: string): string {
  const { state, pending } = mirror;
  if (pending) return `${COMPUTER_NAME} is deciding…`;
  if (state.phase === GamePhase.SETUP) return `${COMPUTER_NAME} is setting up…`;
  const kickoff = kickoffTurnOf(state);
  if (kickoff && state.turn.teamId === computerTeamId)
    return `${COMPUTER_NAME} is playing ${kickoff.event}…`;
  if (state.phase === GamePhase.KICKOFF) return `${COMPUTER_NAME} is kicking off…`;
  const team = mirror.teamById(state.activeTeamId);
  return team?.id === computerTeamId
    ? `${possessive(COMPUTER_NAME)} turn (${team.name})…`
    : "Waiting…";
}

export function startComputerSession(options: {
  match: RustMatch;
  eventBus: HostEventBus;
  humanTeamId: string;
  computer: { teamId: string; difficulty: Difficulty };
}): OnlineMatch {
  const { match, eventBus, humanTeamId, computer } = options;
  const { mirror, host } = match;
  const side = new ComputerSide({
    match,
    eventBus,
    teamId: computer.teamId,
    level: computer.difficulty,
  });
  const run = (command: HeadlessCommand) => Promise.resolve(executeOn(host, mirror, command));
  return {
    kind: "computer",
    role: "host",
    code: "computer",
    myTeamId: humanTeamId,
    opponentName: COMPUTER_NAME,
    coachName: (teamId) => (teamId === computer.teamId ? COMPUTER_NAME : "You"),
    teams: match.teams,
    mayAct: () => !side.isThinking() && ownsDecision(mirror, humanTeamId),
    waitingLabel: () => waitingLabel(match, computer.teamId),
    pendingDecision: () => mirror.pending,
    decidingTeamId: () => {
      if (!mirror.pending) return null;
      return side.owns() ? computer.teamId : humanTeamId;
    },
    run,
    sendChat: nothing,
    onChatMessage: () => nothing,
    chatHistory: () => [],
    onFatalError: () => nothing,
    saveState: nothing,
    setClockPaused: nothing,
    runProgressionCommand: run,
    close: () => {
      side.close();
    },
  };
}
