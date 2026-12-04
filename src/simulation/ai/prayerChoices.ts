import { GameConfig } from "../../config/GameConfig";
import { type Player } from "../../types/Player";
import { SkillType, getSkill } from "../../types/Skills";
import { type DopeStat } from "../../types/decisions";
import { twoD6 } from "./chance";
import {
  HALF_SAVED,
  type Valuer,
  driveTurns,
  halfWorth,
  matchTurnsLeft,
  turnsWorth,
} from "./playerWorth";
import { handlerRating, stopperRating } from "./threatTargets";

export interface Gift {
  player: Player;
  gain: number;
  stat?: DopeStat;
  skill?: string;
}

const COLLAPSE = 1 / 3;

function doped(p: Player, stat: DopeStat): Player {
  const stats =
    stat === "ST"
      ? { ...p.stats, ST: p.stats.ST + 1 }
      : { ...p.stats, AG: p.stats.AG - 1 };
  return { ...p, stats };
}

function ratingGain({ w }: Valuer, before: Player, after: Player): number {
  return (
    w.scorerOut * (handlerRating(after) - handlerRating(before)) +
    w.stopperDown * (stopperRating(after) - stopperRating(before))
  );
}

function dopeGain(v: Valuer, p: Player, stat: DopeStat): number {
  const turns = matchTurnsLeft(v.board);
  const gain =
    (ratingGain(v, p, doped(p, stat)) * turns) / GameConfig.TURNS_PER_HALF;
  const ends = Math.max(0, Math.ceil(turns / driveTurns()) - 1);
  const collapse =
    (1 - (1 - COLLAPSE) ** ends) * HALF_SAVED * turnsWorth(v, p, turns / 2);
  return gain - collapse;
}

function bestGift(gifts: readonly Gift[]): Gift | null {
  let best: Gift | null = null;
  for (const gift of gifts) if (!best || gift.gain > best.gain) best = gift;
  return best;
}

export function youDope(
  v: Valuer,
  players: readonly Player[],
  stats: readonly DopeStat[]
): Gift | null {
  const best = bestGift(
    players.flatMap((player) =>
      stats.map((stat) => ({ player, stat, gain: dopeGain(v, player, stat) }))
    )
  );
  return best && best.gain > 0 ? best : null;
}

export const worthiest = (v: Valuer, players: readonly Player[]) =>
  bestGift(players.map((player) => ({ player, gain: halfWorth(v, player) })));

export const ironMan = (v: Valuer, players: readonly Player[]) =>
  bestGift(
    players.map((player) => ({
      player,
      gain:
        halfWorth(v, player) *
        (twoD6(player.stats.AV) - twoD6(player.stats.AV + 1)),
    }))
  );

export const knuckleDusters = (players: readonly Player[]) =>
  bestGift(players.map((player) => ({ player, gain: stopperRating(player) })));

const skillNamed = (name: string) =>
  Object.values(SkillType).find((skill) => skill === name);

export function intensiveTraining(
  v: Valuer,
  player: Player,
  skills: readonly string[]
): Gift | null {
  const gain = (name: string) => {
    const skill = skillNamed(name);
    if (!skill) return -Infinity;
    const trained = { ...player, skills: [...player.skills, getSkill(skill)] };
    return ratingGain(v, player, trained);
  };
  return bestGift(
    skills.map((name) => ({ player, skill: name, gain: gain(name) }))
  );
}
