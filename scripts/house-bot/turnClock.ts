import {
  type LobbyDoc,
  nextTurnDeadline,
  setTurnDeadline,
  type TimerState,
} from "../../src/firebase/lobby";
import { ServiceContainer } from "../../src/services/ServiceContainer";
import { GamePhase } from "../../src/types/GameState";
import { type Away, type Table } from "./matchDuties";

const engine = () => ServiceContainer.getInstance().gameService;

function turnKey(): string {
  const { turn } = engine().getState();
  return `${turn.teamId}:${String(turn.isHalf2 ? 2 : 1)}:${String(turn.turnNumber)}`;
}

function botsTurn(table: Table): boolean {
  return engine().getActiveTeamId() === table.match.myTeamId;
}

function writeDeadline(table: Table, deadline: number | null): void {
  setTurnDeadline(table.code, deadline, turnKey()).catch(() => undefined);
}

export function startTurnClock(table: Table, turnSeconds: number): void {
  if (turnSeconds <= 0 || !botsTurn(table)) return;
  writeDeadline(table, nextTurnDeadline(turnSeconds, Date.now()));
}

function opponentDeciding(table: Table): boolean {
  const deciding = table.match.decidingTeamId();
  if (engine().getPhase() !== GamePhase.PLAY || deciding === null) return false;
  return botsTurn(table) && deciding !== engine().getActiveTeamId();
}

function stoppedAt(table: Table, away: Away): number | null {
  if (away) return Math.min(away.since, Date.now());
  return opponentDeciding(table) ? Date.now() : null;
}

function remainingAt({ timer, at, turnSeconds }: { timer: TimerState; at: number; turnSeconds: number }): number | null {
  if (timer.turn !== turnKey()) return turnSeconds * 1000;
  return timer.deadline === null ? null : Math.max(0, timer.deadline - at);
}

function resume(table: Table, timer: TimerState): void {
  const stopped = table.clock.stopped;
  table.clock.stopped = null;
  const remaining = stopped?.remaining ?? null;
  if (remaining === null || !(stopped?.away || botsTurn(table))) return;
  table.clock.staleDeadline = timer.deadline;
  writeDeadline(table, Date.now() + remaining);
}

function endIfOutOfTime(table: Table, timer: TimerState): void {
  const { deadline } = timer;
  if (!botsTurn(table) || engine().getPhase() !== GamePhase.PLAY) return;
  if (deadline === null || timer.pausedBy || timer.turn !== turnKey()) return;
  if (deadline === table.clock.staleDeadline || deadline === table.clock.endedFor) return;
  if (Date.now() <= deadline || table.match.pendingDecision()) return;
  table.clock.endedFor = deadline;
  table.say("the bot's turn ran out of time");
  engine().endTurn();
}

export function keepTurnClock(table: Table, lobby: LobbyDoc, away: Away): void {
  const { timer, settings } = lobby;
  if (settings.turnSeconds <= 0 || !timer) return;
  const at = stoppedAt(table, away);
  if (at !== null) {
    table.clock.stopped ??= { at, away: away !== null, remaining: remainingAt({ timer, at, turnSeconds: settings.turnSeconds }) };
    return;
  }
  if (table.clock.stopped) {
    resume(table, timer);
    return;
  }
  endIfOutOfTime(table, timer);
}
