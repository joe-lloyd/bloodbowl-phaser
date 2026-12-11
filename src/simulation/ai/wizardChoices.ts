import { type WizardSpell } from "../../types/decisions";
import { type Context } from "./activationContext";
import {
  type FieldPlayer,
  type Square,
  carrierOf,
  distance,
  standing,
} from "./board";
import { armourHit } from "./chance";
import { scoresNextTurn } from "./latePlans";
import { carriedValue } from "./carriedInjuries";
import { driveTurns, holdWorth, matchTurnsLeft } from "./playerWorth";
import { handlerRating } from "./threatTargets";

export interface Cast {
  worth: number;
  playerId?: string;
  spell?: WizardSpell;
  skill?: string;
  x?: number;
  y?: number;
}

const FIREBALL_HITS = 1 / 2;
const NOVICE_WORKS = 4 / 6;
const FIREBOLT = "Firebolt";
const TRANSMUTATION = "Transmutation";

const zapChance = (p: FieldPlayer) =>
  Math.min(5, Math.max(1, 7 - p.stats.ST)) / 6;

function carrierStop(c: Context, p: FieldPlayer): number {
  const { board, w } = c;
  if (carrierOf(board)?.id !== p.id) return 0;
  return w.carrierKnockdown + w.stopScore * w.touchdown * scoresNextTurn(board, p);
}

export function downWorth(c: Context, p: FieldPlayer): number {
  if (carrierOf(c.board)?.id === p.id) return carrierStop(c, p);
  const { scorer, stopper } = c.removal(p);
  return c.w.knockdown + c.w.scorerDown * scorer + c.w.stopperDown * stopper;
}

function hitWorth(c: Context, p: FieldPlayer, armour: number): number {
  const struck = armourHit(p, armour).casualty;
  const hurt = struck * c.casualty;
  if (p.teamId === c.board.us) {
    const ball = carrierOf(c.board)?.id === p.id ? c.w.ballLoss : 0;
    return -hurt - (standing(p) ? c.downed + ball : 0);
  }
  return (
    hurt + (standing(p) ? downWorth(c, p) : 0) + carriedValue(c, p, struck)
  );
}

function frogWorth(c: Context, p: FieldPlayer, drives: number): number {
  const turns = Math.max(1, matchTurnsLeft(c.board));
  const share = Math.min(1, (drives * driveTurns()) / turns);
  const { scorer, stopper } = c.removal(p);
  return (
    carrierStop(c, p) +
    share * (c.w.scorerOut * scorer + c.w.stopperDown * stopper)
  );
}

const within = (c: Context, at: Square, reach: number) =>
  c.board.everyone.filter((p) => distance(p.gridPosition, at) <= reach);

function fireball(c: Context, at: Square): number {
  return within(c, at, 1).reduce(
    (sum, p) => sum + FIREBALL_HITS * hitWorth(c, p, 1),
    0
  );
}

function stray(c: Context, target: FieldPlayer): number {
  const others = c.board.everyone.filter((p) => p.id !== target.id);
  const near = Math.min(
    ...others.map((p) => distance(p.gridPosition, target.gridPosition))
  );
  const hit = others.filter(
    (p) => distance(p.gridPosition, target.gridPosition) === near
  );
  return hit.reduce((sum, p) => sum + hitWorth(c, p, 0), 0) / Math.max(1, hit.length);
}

function holdFor(c: Context, best: Cast, chance: (p: FieldPlayer) => number) {
  const { w } = c;
  let handler: FieldPlayer | undefined;
  for (const p of c.board.theirs)
    if (!handler || handlerRating(p) > handlerRating(handler)) handler = p;
  const likeliest = handler ? chance(handler) : 0;
  const hold = holdWorth({
    now: best.worth,
    later: [
      {
        worth: likeliest * (w.carrierKnockdown + w.stopScore * w.touchdown),
        rate: w.carrierThreatRate,
      },
    ],
    turns: matchTurnsLeft(c.board),
    held: 1,
  });
  return best.worth > 0 && best.worth >= hold ? best : null;
}

function bestCast(casts: readonly Cast[]): Cast | null {
  let best: Cast | null = null;
  for (const cast of casts) if (!best || cast.worth > best.worth) best = cast;
  return best;
}

const targets = (c: Context, ids: readonly string[]) =>
  c.board.theirs.filter((p) => ids.includes(p.id));

export function sportsWizard(c: Context, ids: readonly string[]): Cast | null {
  const best = bestCast(
    targets(c, ids).flatMap((p): Cast[] => [
      { worth: zapChance(p) * frogWorth(c, p, 1), spell: "zap", playerId: p.id },
      { worth: fireball(c, p.gridPosition), spell: "fireball", ...p.gridPosition },
    ])
  );
  return best && holdFor(c, best, zapChance);
}

export function noviceWizard(c: Context, ids: readonly string[]): Cast | null {
  const best = bestCast(
    targets(c, ids).flatMap((p): Cast[] => [
      {
        worth: NOVICE_WORKS * hitWorth(c, p, 0) + (1 - NOVICE_WORKS) * stray(c, p),
        playerId: p.id,
        skill: FIREBOLT,
      },
      {
        worth: NOVICE_WORKS * frogWorth(c, p, 2),
        playerId: p.id,
        skill: TRANSMUTATION,
      },
    ])
  );
  return best && holdFor(c, best, () => NOVICE_WORKS);
}
