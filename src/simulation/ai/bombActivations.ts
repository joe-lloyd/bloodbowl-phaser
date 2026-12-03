import {
  type FieldPlayer as Player,
  type Square,
  carrierOf,
  distance,
  key,
  neighbours,
  standing,
} from "./board";
import { hasTackleZone } from "../../types/Player";
import type { Candidate } from "../candidates";
import { shortThrowAims } from "../../game/rules/throwTeammate";
import { weatherEffects } from "../../game/rules/weather";
import { clampToPitch } from "../../game/rules/pitchBounds";
import {
  bombInterceptPreviewLine,
  catchTarget,
} from "../../game/rules/rollPreview";
import { type Context, tierFor } from "./activationContext";
import type { Activation } from "./activations";
import { contactBonus, targetValue } from "./blockActivations";
import { casualtyChance, d6 } from "./chance";
import {
  DIRECTIONS,
  accuracyCounts,
  bombScatter,
  cellAt,
} from "./teammateActivations";

const CAUGHT_IN_BLAST = d6(4);

const REACH = 4;
const SIDE = 2 * REACH + 1;
const SHORTLIST = 3;
const SCATTER_STEP = 1 / DIRECTIONS.length;
const MAX_RETHROWS = 5;

const offset = (dx: number, dy: number) => (dy + REACH) * SIDE + dx + REACH;

function spread(
  table: ReadonlyMap<number, number>,
  centre: number,
  ring: number
): Map<number, number> {
  const out = new Map<number, number>();
  const bump = (at: number, p: number) => out.set(at, (out.get(at) ?? 0) + p);
  for (const [at, p] of table) {
    const [dx, dy] = [(at % SIDE) - REACH, Math.floor(at / SIDE) - REACH];
    if (centre > 0) bump(at, p * centre);
    for (const [ex, ey] of DIRECTIONS) bump(offset(dx + ex, dy + ey), p * ring);
  }
  return out;
}

const AIMED = new Map([[offset(0, 0), 1]]);
const SCATTERED = spread(
  spread(spread(AIMED, 0, SCATTER_STEP), 0, SCATTER_STEP),
  0,
  SCATTER_STEP
);
const ACCURATE_HITS = spread(AIMED, 1, CAUGHT_IN_BLAST);
const SCATTERED_HITS = spread(SCATTERED, 1, CAUGHT_IN_BLAST);

const rivalsOf = ({ board }: Context, player: Player) =>
  player.teamId === board.us ? board.theirs : board.ours;

const teamOf = ({ board }: Context, player: Player) =>
  player.teamId === board.us ? board.ours : board.theirs;

function remembered<T>(
  worth: (item: T) => number,
  id: (item: T) => number | string
): (item: T) => number {
  const seen = new Map<number | string, number>();
  return (item) => {
    let value = seen.get(id(item));
    if (value === undefined) seen.set(id(item), (value = worth(item)));
    return value;
  };
}

function hitWorth(c: Context, bomber: Player, victim: Player): number {
  const hurt = casualtyChance(bomber, victim);
  if (victim.teamId === c.board.us) {
    const ballLost = carrierOf(c.board)?.id === victim.id ? c.w.ballLoss : 0;
    const knocked = standing(victim) ? c.w.ownDown : 0;
    return -(hurt * c.casualty + ballLost + knocked);
  }
  if (standing(victim))
    return targetValue(c, bomber, victim) - contactBonus(c, victim);
  return hurt * (c.casualty + c.w.scorerOut * c.removal(victim).scorer);
}

interface Bomb {
  c: Context;
  bomber: Player;
  worth: (victim: Player) => number;
  blastAt: (at: Square) => number;
  rethrows: Map<string, number>;
}

function bombFor(c: Context, bomber: Player): Bomb {
  const worth = remembered<Player>(
    (victim) => hitWorth(c, bomber, victim),
    (victim) => victim.id
  );
  const blastAt = remembered<Square>((at) => {
    const direct = c.board.occupant[key(at)];
    let value = direct ? worth(direct) : 0;
    for (const square of neighbours(at)) {
      const near = c.board.occupant[key(square)];
      if (near) value += CAUGHT_IN_BLAST * worth(near);
    }
    return value;
  }, key);
  return { c, bomber, worth, blastAt, rethrows: new Map() };
}

function markers(c: Context, player: Player): number {
  return rivalsOf(c, player).filter(
    (rival) =>
      hasTackleZone(rival) &&
      distance(rival.gridPosition, player.gridPosition) === 1
  ).length;
}

function throwOdds(c: Context, thrower: Player, target: Square) {
  const from = thrower.gridPosition;
  const range = c.board.gs.getPassController().measureRange(from, target);
  const modifier =
    range.modifier -
    markers(c, thrower) +
    weatherEffects(c.board.weather).passingAbility;
  const [accurate, fumble] = accuracyCounts(thrower.stats.PA, modifier);
  return {
    accurate: accurate / 6,
    scatter: (6 - accurate - fumble) / 6,
    fumble: fumble / 6,
    needed: Math.max(2, Math.min(6, thrower.stats.PA - modifier)),
  };
}

function catchChance(c: Context, sitter: Player): number {
  if (!hasTackleZone(sitter)) return 0;
  const state = c.board.gs.getState();
  return d6(catchTarget(sitter, rivalsOf(c, sitter), state, "pass"));
}

interface Leg {
  thrower: Player;
  target: Square;
  depth: number;
}

interface Interception {
  chance: number;
  by: Player | null;
}

function interception(c: Context, leg: Leg, accurate: boolean): Interception {
  const rivals = rivalsOf(c, leg.thrower);
  const eligible = c.board.gs.getPassController().checkInterceptions({
    from: leg.thrower.gridPosition,
    target: leg.target,
    opponents: rivals,
    isAccurate: accurate,
  });
  let best: Interception = { chance: 0, by: null };
  for (const { playerId } of eligible) {
    const by = rivals.find((p) => p.id === playerId);
    if (!by) continue;
    const line = bombInterceptPreviewLine(by, teamOf(c, leg.thrower));
    const chance = d6(accurate ? line.accurate : line.inaccurate);
    if (chance > best.chance) best = { chance, by };
  }
  return best;
}

function nearestRival(c: Context, holder: Player): Square {
  let nearest: Player | undefined;
  for (const rival of rivalsOf(c, holder)) {
    const gap = distance(rival.gridPosition, holder.gridPosition);
    if (!nearest || gap < distance(nearest.gridPosition, holder.gridPosition))
      nearest = rival;
  }
  return (nearest ?? holder).gridPosition;
}

function rethrow(bomb: Bomb, holder: Player, depth: number): number {
  const id = `${holder.id}/${String(depth)}`;
  let value = bomb.rethrows.get(id);
  if (value !== undefined) return value;
  value =
    depth + 1 >= MAX_RETHROWS
      ? bomb.blastAt(holder.gridPosition)
      : resolve(bomb, {
          thrower: holder,
          target: nearestRival(bomb.c, holder),
          depth: depth + 1,
        });
  bomb.rethrows.set(id, value);
  return value;
}

function land(bomb: Bomb, at: Square, depth: number): number {
  const sitter = bomb.c.board.occupant[key(at)];
  const caught = sitter ? catchChance(bomb.c, sitter) : 0;
  const thrownOn = sitter && caught > 0 ? rethrow(bomb, sitter, depth) : 0;
  return caught * thrownOn + (1 - caught) * bomb.blastAt(at);
}

function landed(bomb: Bomb, leg: Leg, accurate: boolean): number {
  if (accurate) return land(bomb, clampToPitch(leg.target), leg.depth);
  let value = 0;
  for (const [cell, p] of bombScatter(leg.target))
    value += p * land(bomb, cellAt(cell), leg.depth);
  return value;
}

function flight(bomb: Bomb, leg: Leg, accurate: boolean): number {
  const stolen = interception(bomb.c, leg, accurate);
  const thrownOn = stolen.by ? rethrow(bomb, stolen.by, leg.depth) : 0;
  return (
    stolen.chance * thrownOn + (1 - stolen.chance) * landed(bomb, leg, accurate)
  );
}

function resolve(bomb: Bomb, leg: Leg): number {
  const { c } = bomb;
  const odds = throwOdds(c, leg.thrower, leg.target);
  const turnover = leg.thrower.teamId === c.board.us ? c.turnover : 0;
  return (
    odds.fumble * (bomb.blastAt(leg.thrower.gridPosition) - turnover) +
    odds.accurate * flight(bomb, leg, true) +
    odds.scatter * flight(bomb, leg, false)
  );
}

function quickValue(bomb: Bomb, aim: Square): number | null {
  const { c, bomber } = bomb;
  const odds = throwOdds(c, bomber, aim);
  let value = odds.fumble * (bomb.blastAt(bomber.gridPosition) - c.turnover);
  let reached = false;
  for (const victim of c.board.everyone) {
    if (distance(victim.gridPosition, aim) > REACH) continue;
    reached = true;
    const at = offset(
      victim.gridPosition.x - aim.x,
      victim.gridPosition.y - aim.y
    );
    const hit =
      odds.accurate * (ACCURATE_HITS.get(at) ?? 0) +
      odds.scatter * (SCATTERED_HITS.get(at) ?? 0);
    value += hit * bomb.worth(victim);
  }
  const sitter = c.board.occupant[key(aim)];
  if (sitter)
    value -= odds.accurate * catchChance(c, sitter) * bomb.blastAt(aim);
  return reached ? value : null;
}

function shortlist(bomb: Bomb, aims: readonly Square[]): Square[] {
  return aims
    .flatMap((aim) => {
      const value = quickValue(bomb, aim);
      return value === null ? [] : { aim, value };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, SHORTLIST)
    .map(({ aim }) => aim);
}

function throwAt(bomb: Bomb, aim: Square): Activation {
  const { c, bomber } = bomb;
  const odds = throwOdds(c, bomber, aim);
  return {
    player: bomber,
    action: "throwBomb",
    intent: { kind: "bomb", aim },
    tier: tierFor(1 - odds.fumble, c.w.sureBlock, "sure-block"),
    value: resolve(bomb, { thrower: bomber, target: aim, depth: 0 }),
    rolls: [{ kind: "pass", target: odds.needed }],
  };
}

const ONLY_A_NATURAL_ONE = 1 / 6;

function safeAims(c: Context, bomber: Player): Square[] {
  if (markers(c, bomber) > 0) return [];
  return shortThrowAims(bomber.gridPosition).filter((aim) => {
    const range = c.board.gs
      .getPassController()
      .measureRange(bomber.gridPosition, aim);
    const odds = throwOdds(c, bomber, aim);
    return range.type === "Quick Pass" && odds.fumble <= ONLY_A_NATURAL_ONE;
  });
}

export function bombActivations(c: Context, bomber: Player): Activation[] {
  if (!standing(bomber)) return [];
  const bomb = bombFor(c, bomber);
  const aims = shortlist(bomb, safeAims(c, bomber));
  let best: Activation | null = null;
  for (const aim of aims) {
    const plan = throwAt(bomb, aim);
    if (!best || plan.value > best.value) best = plan;
  }
  return best && best.value > 0 ? [best] : [];
}

export function bombStep(
  candidates: readonly Candidate[],
  id: string,
  aim: Square
): number {
  return candidates.findIndex(({ commands }) => {
    const command = commands[0];
    return (
      command.type === "throw-bomb" &&
      command.throwerId === id &&
      command.x === aim.x &&
      command.y === aim.y
    );
  });
}
