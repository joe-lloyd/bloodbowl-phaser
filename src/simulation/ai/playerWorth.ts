import { GameConfig } from "../../config/GameConfig";
import { type Player, PlayerStatus } from "../../types/Player";
import { playerValue } from "../../types/Team";
import { type Board } from "./board";
import { teamShare } from "./threatTargets";
import { type Weights } from "./weights";

export interface Valuer {
  board: Board;
  w: Weights;
}

export const HALF_SAVED = 1 / 2;

const DRIVES_PER_HALF = 2;

export const driveTurns = (): number =>
  GameConfig.TURNS_PER_HALF / DRIVES_PER_HALF;

const PLAYING: ReadonlySet<PlayerStatus> = new Set([
  PlayerStatus.ACTIVE,
  PlayerStatus.PRONE,
  PlayerStatus.STUNNED,
  PlayerStatus.RESERVE,
]);

export function matchTurnsLeft(board: Board): number {
  const half = GameConfig.TURNS_PER_HALF;
  const left = Math.max(0, half - board.gs.getTurnNumber(board.us));
  return board.half2 ? left : left + half;
}

const squad = (board: Board, teamId = board.us): Player[] =>
  (board.gs.getTeam(teamId)?.players ?? []).filter((p) =>
    PLAYING.has(p.status)
  );

const priceScale = (w: Weights, p: Player) =>
  w.ownDown * Math.max(1, playerValue(p) / 50_000);

export function halfWorth({ board, w }: Valuer, p: Player): number {
  const team = [...squad(board, p.teamId).filter((m) => m.id !== p.id), p];
  const share = teamShare(team, p);
  return (
    priceScale(w, p) + w.scorerOut * share.scorer + w.stopperDown * share.stopper
  );
}

export const turnsWorth = (v: Valuer, p: Player, turns: number): number =>
  (halfWorth(v, p) * turns) / GameConfig.TURNS_PER_HALF;

export const lastingWorth = ({ board, w }: Valuer, p: Player): number =>
  board.persistentInjuries ? priceScale(w, p) * (w.seasonInjury - 1) : 0;

interface Use {
  worth: number;
  rate: number;
}

interface Hold {
  now: number;
  later: readonly Use[];
  turns: number;
  held: number;
}

export function holdWorth({ now, later, turns, held }: Hold): number {
  const better = later.filter((use) => use.worth > now);
  const rate = better.reduce((sum, use) => sum + use.rate, 0);
  if (rate === 0) return 0;
  const expected = rate * turns;
  let fewer = 0;
  let term = Math.exp(-expected);
  for (let k = 0; k < held; k++) {
    fewer += term;
    term *= expected / (k + 1);
  }
  const mean =
    better.reduce((sum, use) => sum + use.rate * use.worth, 0) / rate;
  return (1 - fewer) * mean;
}

export const laterUses = (
  v: Valuer,
  patient: Player,
  use: (mate: Player) => Use
): Use[] =>
  squad(v.board)
    .filter((mate) => mate.id !== patient.id)
    .map((mate) => use(mate));
