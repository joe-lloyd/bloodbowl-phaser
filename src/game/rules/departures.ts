import type { PlayedGame, PlayedGamePlayer } from "../progression/matchHistory";
import type { Player } from "../../types/Player";
import type { DepartedPlayer, Team } from "../../types/Team";

export const DEPARTED_KEPT = 50;

type Former = Pick<Team, "players" | "departed" | "playedGames">;

export interface HistoryLine {
  games: number;
  touchdowns: number;
  casualties: number;
  mvps: number;
  injured: boolean;
}

export type FormerPlayer =
  | { kind: "recorded"; id: string; entry: DepartedPlayer }
  | { kind: "left"; id: string; name: string; number: number; at: number; opponent: string; history: HistoryLine };

const isJourneyman = (id: string) => id.includes("-journeyman-");

export function addDeparture(team: Pick<Team, "departed">, entry: DepartedPlayer): DepartedPlayer[] {
  const others = (team.departed ?? []).filter((past) => past.player.id !== entry.player.id);
  return [...others, entry].slice(-DEPARTED_KEPT);
}

function lastGameWith(games: readonly PlayedGame[], playerId: string): PlayedGame | undefined {
  return [...games]
    .sort((a, b) => b.playedAt - a.playedAt)
    .find((game) => game.players.some((line) => line.playerId === playerId));
}

export function recordDeaths(team: Former, dropped: readonly Player[]): DepartedPlayer[] | undefined {
  const dead = dropped.filter((player) => player.playerKind !== "journeyman" && !isJourneyman(player.id));
  if (dead.length === 0) return team.departed;
  let departed = team.departed ?? [];
  for (const player of dead) {
    if (departed.some((past) => past.player.id === player.id)) continue;
    const game = lastGameWith(team.playedGames ?? [], player.id);
    departed = addDeparture({ departed }, {
      player,
      reason: "died",
      ...(game && { at: game.playedAt, opponent: game.opponent.name }),
    });
  }
  return departed;
}

function historyOf(lines: PlayedGamePlayer[]): HistoryLine {
  return {
    games: lines.length,
    touchdowns: lines.reduce((total, line) => total + line.touchdowns, 0),
    casualties: lines.reduce((total, line) => total + line.casualties, 0),
    mvps: lines.filter((line) => line.mvp).length,
    injured: lines[0]?.injured ?? false,
  };
}

function leftPlayers(team: Former, known: Set<string>): FormerPlayer[] {
  const games = [...(team.playedGames ?? [])].sort((a, b) => b.playedAt - a.playedAt);
  const lines = new Map<string, { game: PlayedGame; lines: PlayedGamePlayer[] }>();
  for (const game of games) {
    for (const line of game.players) {
      if (known.has(line.playerId) || isJourneyman(line.playerId)) continue;
      const seen = lines.get(line.playerId);
      if (seen) seen.lines.push(line);
      else lines.set(line.playerId, { game, lines: [line] });
    }
  }
  return [...lines].map(([id, { game, lines: played }]) => ({
    kind: "left",
    id,
    name: played[0]?.name ?? "",
    number: played[0]?.number ?? 0,
    at: game.playedAt,
    opponent: game.opponent.name,
    history: historyOf(played),
  }));
}

export function formerPlayers(team: Former): FormerPlayer[] {
  const recorded: FormerPlayer[] = [...(team.departed ?? [])]
    .reverse()
    .map((entry) => ({ kind: "recorded", id: entry.player.id, entry }));
  const known = new Set([...team.players.map((player) => player.id), ...recorded.map((former) => former.id)]);
  return [...recorded, ...leftPlayers(team, known)];
}
