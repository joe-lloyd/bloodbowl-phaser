import {
  type Board,
  type FieldPlayer as Player,
  carrierOf,
  distance,
} from "./board";
import { SkillType, hasSkill } from "../../types/Skills";
import type { Player as Rostered } from "../../types/Player";
import { d6, withReroll } from "./chance";
import type { Weights } from "./weights";

export interface Removal {
  scorer: number;
  stopper: number;
}

const has = (p: Rostered, skill: SkillType) => hasSkill(p.skills, skill);
const count = (p: Rostered, skills: readonly SkillType[]) =>
  skills.filter((skill) => has(p, skill)).length;

const SQUARES_FOR_FULL_PACE = 10;
const THROW_NEEDS_A_RECEIVER = 0.5;
const STRENGTH_FOR_A_SURE_HIT = 4;
const TACKLER_BONUS = 0.25;

const UNRELIABLE: readonly (readonly [SkillType, number])[] = [
  [SkillType.REALLY_STUPID, 1 / 2],
  [SkillType.UNCHANNELLED_FURY, 1 / 2],
  [SkillType.ANIMAL_SAVAGERY, 1 / 2],
  [SkillType.BONE_HEAD, 5 / 6],
];

const HANDS = [SkillType.EXTRA_ARMS, SkillType.BIG_HAND] as const;
const SAFE_HANDS = [SkillType.SURE_HANDS, SkillType.CATCH] as const;
const TACKLERS = [
  SkillType.TACKLE,
  SkillType.STRIP_BALL,
  SkillType.DIVING_TACKLE,
] as const;

const rerolledIf = (p: number, skilled: boolean) =>
  skilled ? withReroll(p) : p;

function reach(p: Rostered): number {
  const sprint = has(p, SkillType.SPRINT) ? 1 : 0;
  const sureFeet = has(p, SkillType.SURE_FEET) ? 0.5 : 0;
  return p.stats.MA + 2 + sprint + sureFeet;
}

const pace = (p: Rostered) => Math.min(1, reach(p) / SQUARES_FOR_FULL_PACE);

function hands(p: Rostered): number {
  const pickup = d6(p.stats.AG - count(p, HANDS));
  return rerolledIf(pickup, count(p, SAFE_HANDS) > 0);
}

function evasion(p: Rostered): number {
  const marked = has(p, SkillType.STUNTY) ? 0 : 1;
  const titchy = has(p, SkillType.TITCHY) ? 1 : 0;
  const dodge = d6(p.stats.AG + marked - titchy);
  return (1 + rerolledIf(dodge, has(p, SkillType.DODGE))) / 2;
}

const arm = (p: Rostered) =>
  p.stats.PA <= 0 ? 0 : rerolledIf(d6(p.stats.PA), has(p, SkillType.PASS));

const runs = (p: Rostered) => hands(p) * pace(p) * evasion(p);

function passing(p: Rostered): number {
  return THROW_NEEDS_A_RECEIVER * hands(p) * arm(p);
}

function reliability(p: Rostered): number {
  let left = 1;
  for (const [skill, share] of UNRELIABLE) if (has(p, skill)) left *= share;
  return left;
}

function reliably(quality: (p: Rostered) => number) {
  return (p: Rostered) =>
    has(p, SkillType.NO_BALL) ? 0 : reliability(p) * quality(p);
}

export const carrying = reliably(runs);
export const throwing = reliably(arm);
export const catching = reliably(hands);

function nearLooseBall(board: Board, p: Player): boolean {
  return board.balls.some(
    (ball) =>
      ball.kind === "loose" && distance(ball.at, p.gridPosition) <= reach(p)
  );
}

function handler(board: Board, w: Weights, p: Player): number {
  if (has(p, SkillType.NO_BALL)) return 0;
  const either = 1 - (1 - runs(p)) * (1 - passing(p));
  const ball = nearLooseBall(board, p) ? 1 + w.scorerNearBall : 1;
  return Math.min(1, reliability(p) * either * ball);
}

function stopper(p: Rostered): number {
  const hit =
    p.stats.ST / STRENGTH_FOR_A_SURE_HIT +
    (count(p, TACKLERS) > 0 ? TACKLER_BONUS : 0);
  return reliability(p) * pace(p) * Math.min(1, hit);
}

function lastOneShare(
  target: Player,
  mates: readonly Player[],
  quality: (p: Player) => number
): number {
  let share = quality(target);
  for (const mate of mates)
    if (mate.id !== target.id) share *= 1 - quality(mate);
  return share;
}

export function removalOf(board: Board, w: Weights, target: Player): Removal {
  const mates = board.theirs.filter((p) => p.teamId === target.teamId);
  const weHoldTheBall = carrierOf(board)?.teamId === board.us;
  return {
    scorer: lastOneShare(target, mates, (p) => handler(board, w, p)),
    stopper: weHoldTheBall ? lastOneShare(target, mates, stopper) : 0,
  };
}
