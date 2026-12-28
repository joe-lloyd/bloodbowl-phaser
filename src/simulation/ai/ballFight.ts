import { GameConfig } from "../../config/GameConfig";
import { type Player, PlayerStatus, hasTackleZone } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import {
  type Board,
  type FieldPlayer,
  type Square,
  acrossGap,
  ballFocuses,
  canCarry,
  distance,
  firstBall,
  pitchWidth,
  standing,
  toGoal,
} from "./board";

export const BALL_FIGHT_FEATURES = [
  "ballToGoal",
  "oursHit",
  "oursReachers",
  "oursCanMake",
  "oursDodge",
  "oursNear",
  "oursAhead",
  "theirsGoalside",
  "theirsProne",
  "looseOurs",
  "looseTheyScore",
  "looseWeScore",
  "looseCloser",
] as const;

type BallFight = Partial<Record<(typeof BALL_FIGHT_FEATURES)[number], number>>;

const GOAL_SCALE = 25;
const RUSHES = 2;
const RUSH_CHANCE = 0.7;
const FAR = 99;
const NEAR = 3;
const REACHERS_SCALE = 4;
const CLOSER_CAP = 6;

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

const count = <T>(items: readonly T[], test: (item: T) => boolean) =>
  items.filter((item) => test(item)).length;

const turnsAfterThis = (board: Board) =>
  Math.max(0, GameConfig.TURNS_PER_HALF - board.gs.getTurnNumber(board.us));

function dieChance(attacker: Player, defender: Player): number {
  const [block, blocked] = [attacker, defender].map((p) => hasSkill(p.skills, SkillType.BLOCK));
  const dodges =
    hasSkill(defender.skills, SkillType.DODGE) &&
    !hasSkill(attacker.skills, SkillType.TACKLE);
  return 1 / (dodges ? 3 : 2) + (block && !blocked ? 1 / 6 : 0);
}

function diceFor(stronger: number, weaker: number): number {
  if (stronger === weaker) return 1;
  return stronger > 2 * weaker ? 3 : 2;
}

function knockdownChance(die: number, strength: number, against: number): number {
  if (strength > against) return 1 - (1 - die) ** diceFor(strength, against);
  return die ** diceFor(against, strength);
}

function arrivalChance(board: Board, attacker: FieldPlayer, gap: number): number {
  if (gap <= 1) return 1;
  const steps = gap - 1;
  if (steps > attacker.stats.MA + RUSHES) return 0;
  const marked = board.ours.some(
    (p) => hasTackleZone(p) && distance(p.gridPosition, attacker.gridPosition) === 1
  );
  const leaves = marked ? clamp((7 - attacker.stats.AG) / 6, 1 / 6, 5 / 6) : 1;
  return leaves * (steps <= attacker.stats.MA ? 1 : RUSH_CHANCE);
}

function hitsOn(board: Board, carrier: FieldPlayer): number[] {
  const attackers = board.theirs.filter(standing);
  const gapOf = (p: FieldPlayer) => distance(p.gridPosition, carrier.gridPosition);
  const beside = count(attackers, (p) => gapOf(p) <= 1);
  return attackers.map((attacker) => {
    const gap = gapOf(attacker);
    const helpers = beside - (gap <= 1 ? 1 : 0);
    const die = dieChance(attacker, carrier);
    return (
      knockdownChance(die, attacker.stats.ST + helpers, Math.max(1, carrier.stats.ST)) *
      arrivalChance(board, attacker, gap)
    );
  });
}

function turnsToScore(carrier: FieldPlayer, steps: number): number {
  if (steps === 0) return 0;
  return Math.max(1, Math.ceil((steps - RUSHES) / Math.max(1, carrier.stats.MA)));
}

function weCarry(board: Board, carrier: FieldPlayer): BallFight {
  const at = carrier.gridPosition;
  const steps = toGoal(board, at);
  const hits = hitsOn(board, carrier).filter((chance) => chance > 0);
  return {
    oursHit: Math.max(0, ...hits),
    oursReachers: hits.length / REACHERS_SCALE,
    oursCanMake: Number(turnsToScore(carrier, steps) <= turnsAfterThis(board)),
    oursDodge: Number(hasSkill(carrier.skills, SkillType.DODGE)),
    oursNear: count(
      board.ours,
      (p) => standing(p) && p.id !== carrier.id && distance(p.gridPosition, at) <= NEAR
    ),
    oursAhead: count(
      board.theirs,
      (p) =>
        standing(p) &&
        toGoal(board, p.gridPosition) < steps &&
        acrossGap(board, p.gridPosition, at) <= NEAR
    ),
  };
}

function theyCarry(board: Board, at: Square): BallFight {
  const steps = toGoal(board, at);
  return {
    theirsGoalside: count(
      board.ours,
      (p) => standing(p) && toGoal(board, p.gridPosition) > steps
    ),
  };
}

function nobodyCarries(board: Board, at: Square): BallFight {
  const steps = toGoal(board, at);
  const gaps = (players: readonly FieldPlayer[]) =>
    players
      .filter((p) => standing(p) && canCarry(p))
      .map((p) => ({ gap: distance(p.gridPosition, at), reach: p.stats.MA + RUSHES }));
  const [ours, theirs] = [gaps(board.ours), gaps(board.theirs)];
  const scores = (side: typeof ours, left: number) =>
    Number(side.some(({ gap, reach }) => gap + left <= reach));
  const nearest = (side: typeof ours) => Math.min(FAR, ...side.map(({ gap }) => gap));
  return {
    looseOurs: Math.min(3, count(ours, ({ gap }) => gap <= 1)),
    looseTheyScore: scores(theirs, pitchWidth() - 1 - steps),
    looseWeScore: turnsAfterThis(board) > 0 ? scores(ours, steps) : 0,
    looseCloser: clamp(nearest(theirs) - nearest(ours), -CLOSER_CAP, CLOSER_CAP) / CLOSER_CAP,
  };
}

function fightFor(board: Board): BallFight {
  const ball = firstBall(board);
  if (ball.kind === "none") return {};
  const ballToGoal = toGoal(board, ball.at) / GOAL_SCALE;
  if (ball.kind === "loose") return { ballToGoal, ...nobodyCarries(board, ball.at) };
  return ball.carrier.teamId === board.us
    ? { ballToGoal, ...weCarry(board, ball.carrier) }
    : { ballToGoal, ...theyCarry(board, ball.at) };
}

function overBalls(board: Board): BallFight {
  const total: BallFight = {};
  for (const focus of ballFocuses(board)) {
    const fight = fightFor(focus);
    for (const name of BALL_FIGHT_FEATURES)
      total[name] = (total[name] ?? 0) + (fight[name] ?? 0);
  }
  return total;
}

export const ballFight = (board: Board): BallFight => ({
  ...overBalls(board),
  theirsProne: count(board.theirs, (p) => p.status === PlayerStatus.PRONE),
});
