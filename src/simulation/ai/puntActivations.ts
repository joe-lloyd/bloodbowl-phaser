import {
  type FieldPlayer as Player,
  type Square,
  canCarry,
  distance,
  key,
  standing,
  toGoal,
} from "./board";
import type { Activation } from "./activations";
import { type Context, gamble } from "./activationContext";
import { isOnPitch } from "../../game/rules/pitchSquares";
import { catchTarget, pickupTarget } from "../../game/rules/rollPreview";
import { rushAllowance } from "../../game/skills/movement";
import { hasTackleZone } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { type RollTarget, d6, sequenceChance } from "./chance";
import { type Route } from "./routes";
import { rushTarget } from "./routeRules";
import { markRisk, nextTurnReach } from "./latePlans";
import {
  DIRS,
  templateOffset,
  toCardinalIndex,
} from "../../game/operations/throwInTemplate";

const PUNT_AIMS: readonly Square[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

const DIE = [1, 2, 3, 4, 5, 6] as const;

type Landing = { kind: "pitch"; at: Square } | { kind: "crowd"; exit: Square };

interface Punt {
  c: Context;
  carrier: Player;
  collectors: readonly Player[];
  rest: Map<number, number>;
}

function flight(from: Square, way: Square, far: number): Landing {
  let at = from;
  for (let step = 0; step < far; step++) {
    const next = { x: at.x + way.x, y: at.y + way.y };
    if (!isOnPitch(next)) return { kind: "crowd", exit: at };
    at = next;
  }
  return { kind: "pitch", at };
}

function landings(from: Square, aim: Square): Landing[] {
  const facing = toCardinalIndex(aim.x, aim.y);
  return DIE.flatMap((turn) => {
    const way = DIRS[(facing + templateOffset(turn) + 8) % 8];
    return way ? DIE.map((far) => flight(from, way, far)) : [];
  });
}

const turnover = (c: Context): number =>
  c.board.turnsLeft === 0 ? 0 : c.turnover;

function progress({ c, carrier }: Punt, at: Square): number {
  const { board, w } = c;
  if (board.turnsLeft === 0) return 0;
  const gained = toGoal(board, carrier.gridPosition) - toGoal(board, at);
  return gained * w.advance * c.urgency;
}

function replyLoss(c: Context, at: Square): number {
  const { board, w } = c;
  const turns = board.opponentTurnsLeft;
  if (turns === 0 || (board.half2 && board.lead < 0)) return 0;
  const scores = board.theirs.some(
    (o) =>
      hasTackleZone(o) &&
      distance(o.gridPosition, at) + toGoal(board, at, o.teamId) <=
        turns * nextTurnReach(o)
  );
  return scores ? w.ballLoss : 0;
}

function stripChance(c: Context, holder: Player, at: Square): number {
  const marked = Math.min(1, markRisk(c, holder, at) / 2);
  const blitzer = c.board.theirs.some(
    (o) =>
      hasTackleZone(o) &&
      distance(o.gridPosition, at) > 1 &&
      distance(o.gridPosition, at) <= nextTurnReach(o) + 1
  );
  const has = (skill: SkillType) => Number(hasSkill(holder.skills, skill));
  const blitz = blitzer
    ? (3 - has(SkillType.DODGE) - has(SkillType.BLOCK)) / 6
    : 0;
  return 1 - (1 - marked) * (1 - blitz);
}

function unclaimed(punt: Punt, at: Square): number {
  const { board, w } = punt.c;
  if (board.turnsLeft === 0) return -replyLoss(punt.c, at);
  const contested = board.theirs.some(
    (o) => hasTackleZone(o) && distance(o.gridPosition, at) <= nextTurnReach(o)
  );
  return contested ? -w.ballLoss : progress(punt, at) - w.pickup;
}

interface Held {
  holder: Player;
  at: Square;
  used: number | null;
}

function runChance(c: Context, { holder, at, used }: Held): number {
  const goal = toGoal(c.board, at);
  if (goal === 0) return 1;
  if (used === null) return 0;
  const needed = used + goal;
  if (needed > holder.stats.MA + rushAllowance(holder)) return 0;
  const rushes = Math.max(0, needed - Math.max(holder.stats.MA, used));
  return d6(rushTarget(c.board, holder)) ** rushes;
}

function held(punt: Punt, { holder, at, used }: Held): number {
  const { c } = punt;
  const keep =
    c.board.turnsLeft === 0
      ? -replyLoss(c, at) * stripChance(c, holder, at)
      : progress(punt, at);
  const run = runChance(c, { holder, at, used });
  if (run === 0) return keep;
  const scored =
    run * c.w.touchdown + (1 - run) * (unclaimed(punt, at) - turnover(c));
  return Math.max(keep, scored);
}

function collect(punt: Punt, collector: Player, at: Square): number {
  const { c } = punt;
  const route = c.routes(collector).get(key(at));
  if (!route) return -Infinity;
  const state = c.board.gs.getState();
  const pickup: RollTarget = {
    kind: "pickup",
    target: pickupTarget(collector, at, c.board.theirs, state),
  };
  const chance = sequenceChance(
    [{ player: collector, rolls: [...route.rolls, pickup] }],
    c.teamReroll,
    (player, skill) =>
      c.board.gs.getRerollArbiter().skillRerollAvailable(player, skill)
  );
  const worth = held(punt, { holder: collector, at, used: route.path.length });
  return chance * worth + (1 - chance) * (unclaimed(punt, at) - turnover(c));
}

function loose(punt: Punt, at: Square): number {
  const known = punt.rest.get(key(at));
  if (known !== undefined) return known;
  const value = Math.max(
    unclaimed(punt, at),
    ...punt.collectors.map((collector) => collect(punt, collector, at))
  );
  punt.rest.set(key(at), value);
  return value;
}

function caught(punt: Punt, catcher: Player, at: Square): number {
  const { c } = punt;
  const ours = catcher.teamId === c.board.us;
  const against = ours ? c.board.theirs : c.board.ours;
  const state = c.board.gs.getState();
  const chance = d6(catchTarget(catcher, against, state, "handoff") + 1);
  const used = c.available.has(catcher.id) ? 0 : null;
  const worth = ours
    ? held(punt, { holder: catcher, at, used })
    : -turnover(c) -
      (c.board.turnsLeft === 0 ? replyLoss(c, at) : c.w.ballLoss);
  return chance * worth + (1 - chance) * loose(punt, at);
}

function landingWorth(punt: Punt, landing: Landing): number {
  if (landing.kind === "crowd")
    return unclaimed(punt, landing.exit) - turnover(punt.c);
  const { at } = landing;
  const under = punt.c.board.occupant[key(at)];
  if (!under || under.id === punt.carrier.id || !standing(under))
    return loose(punt, at);
  return caught(punt, under, at);
}

function keeping(punt: Punt, at: Square): number {
  const { c, carrier } = punt;
  if (c.board.turnsLeft > 0) return progress(punt, at);
  return -replyLoss(c, at) * stripChance(c, carrier, at);
}

function puntFrom(punt: Punt, from: Square, aim: Square): number {
  const all = landings(from, aim);
  const sum = all.reduce(
    (total, landing) => total + landingWorth(punt, landing),
    0
  );
  return sum / Math.max(1, all.length);
}

function origins(c: Context, carrier: Player): (Route | null)[] {
  const walks = [...c.plainRoutes(carrier).values()].filter(
    (route) => route.chance >= c.w.safeMove && toGoal(c.board, route.to) > 0
  );
  return [null, ...walks];
}

function collectorsFor(c: Context, carrier: Player): Player[] {
  return c.board.ours.filter(
    (p) =>
      p.id !== carrier.id &&
      standing(p) &&
      canCarry(p) &&
      c.available.get(p.id)?.has("move") === true
  );
}

interface Kick {
  route: Route | null;
  value: number;
}

function bestKick(
  punt: Punt,
  starts: readonly (Route | null)[],
  aim: Square
): Kick {
  const { c, carrier } = punt;
  const kept = keeping(punt, carrier.gridPosition);
  let best: Kick = { route: null, value: -Infinity };
  for (const route of starts) {
    const from = route?.to ?? carrier.gridPosition;
    const worth = puntFrom(punt, from, aim);
    if (worth <= keeping(punt, from)) continue;
    const value = route
      ? gamble(c, route.chance, worth - kept) -
        (1 - route.chance) * c.w.ballLoss
      : worth - kept;
    if (value > best.value) best = { route, value };
  }
  return best;
}

export function puntActivations(c: Context, carrier: Player): Activation[] {
  const punt: Punt = {
    c,
    carrier,
    collectors: collectorsFor(c, carrier),
    rest: new Map(),
  };
  const starts = origins(c, carrier);
  return PUNT_AIMS.map((aim): Activation => {
    const { route, value } = bestKick(punt, starts, aim);
    return {
      player: carrier,
      action: "punt",
      intent: { kind: "punt", aim, route },
      tier: "risky",
      value,
      rolls: route?.rolls ?? [],
    };
  });
}
