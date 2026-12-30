import type { GameEventMap } from "../services/EventBus";
import { GameEventNames } from "../types/events";
import type { Mirror } from "./Mirror";

type Told = Readonly<Record<string, unknown>>;
type Revive = (data: Told, mirror: Mirror) => unknown;

const isTold = (data: unknown): data is Told =>
  typeof data === "object" && data !== null;

const withTeams =
  (...keys: string[]): Revive =>
  (data, mirror) => ({
    ...data,
    ...Object.fromEntries(keys.map((key) => [key, mirror.teamById(data[key])])),
  });

const ownPlayer: Revive = (data, mirror) => mirror.playerById(data["id"]);

const ownPlayers = (players: unknown, mirror: Mirror): unknown[] =>
  Array.isArray(players)
    ? players.map((player: unknown) => (isTold(player) ? ownPlayer(player, mirror) : player))
    : [];

const withSpend: Revive = (data, { state }) => ({ ...data, spend: state.turn.spend });

const CLEARED_WITH_NULL = new Set<keyof GameEventMap>([
  GameEventNames.UI_RoutePreview,
  GameEventNames.UI_TargetRollPreview,
  GameEventNames.UI_ActionPlan,
  GameEventNames.UI_PassAimed,
  GameEventNames.UI_PresentMoment,
  GameEventNames.UI_PitchSpeaker,
]);

const REVIVALS = new Map<keyof GameEventMap, Revive>([
  [GameEventNames.PlayerStatusChanged, ownPlayer],
  [GameEventNames.UI_StartWeather, withTeams("team1", "team2")],
  [GameEventNames.UI_StartCoinFlip, withTeams("team1", "team2")],
  [GameEventNames.UI_CoinFlipComplete, withTeams("kickingTeam", "receivingTeam")],
  [GameEventNames.TurnStarted, withSpend],
  [GameEventNames.TurnDataUpdated, withSpend],
  [
    GameEventNames.PlayerSelected,
    ({ player }, mirror) => ({
      player: isTold(player) ? ownPlayer(player, mirror) : null,
    }),
  ],
  [
    GameEventNames.UI_BlockDialog,
    ({ analysis, ...data }, mirror) => ({
      ...data,
      analysis: isTold(analysis)
        ? {
            ...analysis,
            attackerAssists: ownPlayers(analysis["attackerAssists"], mirror),
            defenderAssists: ownPlayers(analysis["defenderAssists"], mirror),
          }
        : analysis,
    }),
  ],
]);

export function revive(event: keyof GameEventMap, data: unknown, mirror: Mirror): unknown {
  if (data === undefined && CLEARED_WITH_NULL.has(event)) return null;
  if (event === GameEventNames.GameStateRestored) return mirror.state;
  if (event === GameEventNames.UI_ShowPlayerInfo) return mirror.playerById(data);
  const revival = REVIVALS.get(event);
  return revival && isTold(data) ? revival(data, mirror) : data;
}
