import type { HeadlessGame } from "../../headless/HeadlessGame";

export interface TimeBank {
  turn: string;
  savedMs: number;
}

interface TimedSearch {
  budget: { deadlineMs?: number };
  bank: TimeBank;
}

function turnOf(game: HeadlessGame): string {
  const { turn } = game.ctx.gameService.getState();
  return `${String(turn.isHalf2)}:${String(turn.turnNumber)}:${turn.teamId}`;
}

export function openTurn({ budget, bank }: TimedSearch, game: HeadlessGame): void {
  const turn = turnOf(game);
  if (bank.turn === turn) return;
  bank.turn = turn;
  bank.savedMs = budget.deadlineMs ?? 0;
}

export function deadlineOf(
  { budget, bank }: TimedSearch,
  startedAt: number
): number | undefined {
  if (budget.deadlineMs === undefined) return undefined;
  return startedAt + budget.deadlineMs + Math.min(bank.savedMs, budget.deadlineMs);
}

export function closeSearch({ budget, bank }: TimedSearch, startedAt: number): void {
  if (budget.deadlineMs === undefined) return;
  bank.savedMs = Math.max(0, bank.savedMs + budget.deadlineMs - (Date.now() - startedAt));
}
