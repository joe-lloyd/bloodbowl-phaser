import { POINTS } from "../../game/deathbowl/points";
import { type FieldPlayer as Player } from "./board";

import { matchesKeyword } from "../../game/skills/rules/keywords";
import { SkillType } from "../../types/Skills";
import { catchTarget } from "../../game/rules/rollPreview";
import { PassController } from "../../game/controllers/PassController";
import {
  sidelineGap,
  type Square,
  canCarry,
  carriedBy,
  distance,
  key,
  neighbours,
  onPitch,
  standing,
  toGoal,
} from "./board";
import {
  type Chance,
  type Outcome,
  type RollTarget,
  passRoll,
  sequenceOutcome,
  IMPOSSIBLE,
} from "./chance";
import { type Route, fallRisk } from "./routes";
import { type ThrowSpot, throwSpots } from "./throwSpots";
import {
  type Context,
  bestReach,
  crowd,
  gamble,
  scoreChanceOf,
  threats,
  tierFor,
} from "./activationContext";
import { launchReady } from "./teammateActivations";
import { stallOf } from "./stallPlans";
import type { Weights } from "./weights";
import { isWallSquare, obstacleKindAt } from "../../game/rules/pitchSquares";
import { activeLayout, activeRules } from "../../game/variants/activeMatch";
import type { Activation } from "./activations";
import { feedingCost, moveFeedingCost, unfedChance } from "./feeding";
import {
  exposureCost,
  lateMoveValue,
  markRisk,
  nextTurnReach,
  scoringValue,
} from "./latePlans";
import { bestBy } from "../../game/core/order";
import { catchRollFor, setPieceCards } from "./setPieceRolls";

export const CORNERS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
] as const;

function cornerHeld(
  board: Context["board"],
  corner: Square,
  carrier: Player
): boolean | null {
  if (!onPitch(corner)) return shelters(corner);
  const there = board.occupant[key(corner)];
  if (!there) return null;
  return (
    there.teamId === board.us && standing(there) && there.id !== carrier.id
  );
}

function cageCorners(c: Context, at: Square, carrier: Player): number {
  const { board, w } = c;
  const helpers = board.ours.filter(
    (p) => p.id !== carrier.id && standing(p) && c.available.has(p.id)
  );
  const used = new Set<string>();
  let cage = 0;
  for (const [dx, dy] of CORNERS) {
    const corner = { x: at.x + dx, y: at.y + dy };
    const held = cornerHeld(board, corner, carrier);
    if (held !== null) {
      cage += Number(held);
      continue;
    }
    const helper = helpers.find(
      (p) =>
        !used.has(p.id) &&
        gamble(c, c.moveRoutes(p).get(key(corner)) ?? 0, w.cageCorner) > 0
    );
    if (!helper) {
      continue;
    }

    used.add(helper.id);
    cage += 1;
  }
  return cage;
}

function shelters(square: Square): boolean {
  return isWallSquare(square) || obstacleKindAt(square) !== undefined;
}

export function carrierSquare(c: Context, at: Square, carrier: Player): number {
  const { board, w } = c;
  const progress =
    board.turnsLeft === 0 || c.goal === "protect" ? 0 : w.advance * c.urgency;
  return -toGoal(board, at) * progress + carrierCover(c, at, carrier);
}

function pressure(c: Context, carrier: Player): number {
  return Math.max(0, -carrierCover(c, carrier.gridPosition, carrier));
}

function carrierCover(c: Context, at: Square, carrier: Player): number {
  const { board, w } = c;
  if (board.opponentTurnsLeft === 0) return launchReady(c, carrier, at);
  const cage = cageCorners(c, at, carrier);

  const exposed = cage >= 3 ? 0 : 1 - cage / 4;
  const edge = sidelineGap(board, at);
  return (
    -(w.cageWalk > 0
      ? markRisk(c, carrier, at)
      : board.marks.getUint8(key(at))) *
      w.carrierMarked -
    threats(board, at) * w.carrierThreat * exposed +
    Math.min(cage, 4) * w.cageCorner -
    sidelineCost(edge, w) -
    exposureCost(c, carrier, at) +
    launchReady(c, carrier, at)
  );
}

function spaceGain(c: Context, carrier: Player, mate: Player): number {
  if (c.board.turnsLeft === 0) return 0;
  const pressed = crowd(c.board, carrier.gridPosition);
  return (
    Math.max(0, pressed - crowd(c.board, mate.gridPosition)) * c.w.sideways
  );
}

export const CARRY_TURNS = 3;

export function paceWorth(
  c: Context,
  faster: number,
  turns = CARRY_TURNS
): number {
  if (c.goal === "protect") return 0;
  return c.w.carrierPace * faster * Math.min(c.board.turnsLeft, turns);
}

function handoverPace(c: Context, from: Player, to: Player): number {
  return paceWorth(c, nextTurnReach(to) - nextTurnReach(from));
}

function scoreActivation(
  c: Context,
  carrier: Player,
  routes: Map<number, Route>
): Activation | null {
  const { board, w } = c;
  const scoring = [...routes.values()].filter((r) => toGoal(board, r.to) === 0);
  const success = (r: Route) =>
    r.chance *
    (1 - unfedChance({ c: c, player: carrier, action: "move", at: r.to }));
  const bestScore = [...scoring].sort(
    (a, b) => success(b) - success(a) || a.squares - b.squares
  )[0];
  if (!bestScore) return null;
  const late = board.turnsLeft === 0;
  const value =
    scoringValue({
      c: c,
      chance: success(bestScore),
      player: carrier,
      ballLoss: w.ballLoss,
      fallChance: fallRisk(bestScore),
      held: bestScore.stopped ?? 0,
    }) +
    success(bestScore) * pressure(c, carrier) -
    feedingCost({
      c: c,
      player: carrier,
      action: "move",
      at: bestScore.to,
      carrying: true,
    });

  const underway =
    board.gs.getMovementUsed(carrier.id) > 0 &&
    board.gs.getState().activePlayer?.id === carrier.id;
  return {
    player: carrier,
    action: "move",
    intent: { kind: "score", route: bestScore },
    tier:
      late || (underway && value > 0)
        ? "score"
        : tierFor(bestScore.chance, w.safeScore, "score"),
    value,
    rolls: bestScore.rolls,
  };
}

type CarrierMove = { route: Route; value: number } | null;

interface CarrierMovesArgs {
  c: Context;
  carrier: Player;
  routes: Map<number, Route>;
  plain: Map<number, Route>;
}

function carrierMoves({ c, carrier, routes, plain }: CarrierMovesArgs): {
  safe: CarrierMove;
  risky: CarrierMove;
} {
  const { w } = c;
  const here = carrierSquare(c, carrier.gridPosition, carrier);
  let safe: CarrierMove = null;
  let risky: CarrierMove = null;
  const candidateRoutes = carrierMoveRoutes(c, carrier, [...plain.values(), ...routes.values()]);
  for (const route of candidateRoutes) {
    const gain = carrierSquare(c, route.to, carrier) - here;
    const ordinary =
      gamble(c, route, gain) -
      fallRisk(route) * w.ballLoss -
      moveFeedingCost(c, carrier, route.to);
    const value = lateMoveValue({
      c: c,
      carrier: carrier,
      route: route,
      ordinary: ordinary,
    });
    const isSafe =
      route.chance >= w.safeMove && plain.get(key(route.to)) === route;
    if (!isSafe && improvesMove(risky, value)) risky = { route, value };
    if (isSafe && gain > 0.5 && improvesMove(safe, value))
      safe = { route, value };
  }
  return { safe, risky };
}

export function carrierActivations(c: Context, carrier: Player): Activation[] {
  const out: Activation[] = [];
  const routes = c.routes(carrier);
  const score = scoreActivation(c, carrier, routes);
  const stalled = score && stallPlans(c, carrier, score);
  if (stalled) return stalled;
  if (score) out.push(score);

  const plain = c.plainRoutes(carrier);
  const { safe, risky } = carrierMoves({ c, carrier, routes, plain });
  for (const [pick, tier] of [
    [safe, "carrier"],
    [risky, "risky"],
  ] as const)
    if (pick)
      out.push({
        player: carrier,
        action: "move",
        intent: { kind: "carrier", route: pick.route },
        tier,
        value: pick.value,
        rolls: pick.route.rolls,
      });
  return out;
}

const ANIMOSITY_PASSES = 5 / 6;

export const animosityPasses = (carrier: Player, mate: Player): number => {
  const animosity = carrier.skills.find((s) => s.type === SkillType.ANIMOSITY);
  return matchesKeyword(mate, animosity?.parameter) ? ANIMOSITY_PASSES : 1;
};

const withAnimosity = (plan: Activation, carrier: Player, mate: Player) => ({
  ...plan,
  value: animosityPasses(carrier, mate) * plan.value,
});

export const stalls = (c: Context, carrier: Player): boolean =>
  stallRoute(c, carrier, c.plainRoutes(carrier)) !== null;

function stallRoute(
  c: Context,
  carrier: Player,
  routes: Map<number, Route>
): Route | null {
  const { board } = c;
  if (board.turnsLeft === 0 || board.turnsLeft > 2) return null;
  if (board.lead <= 0 || activeRules().stallingPenalty === "bottle")
    return null;
  const reach = carrier.stats.MA;
  const here = { route: null, at: carrier.gridPosition };
  const options = [
    here,
    ...[...routes.values()].map((route) => ({ route, at: route.to })),
  ].filter(
    ({ route, at }) =>
      (!route || route.chance >= 0.99) &&
      toGoal(board, at) > 0 &&
      toGoal(board, at) <= reach - 1 &&
      board.marks.getUint8(key(at)) === 0 &&
      threats(board, at) === 0
  );
  if (options.length === 0) return null;

  const safety = (at: Square) =>
    Math.min(99, ...board.theirs.map((o) => distance(o.gridPosition, at))) +
    Math.min(2, sidelineGap(board, at));
  const pick = bestBy(options, (o) => safety(o.at));
  if (!pick) throw new Error("No square to move the ball carrier to");
  return pick.route ?? { to: pick.at, path: [], squares: 0, rolls: [], chance: 1 };
}

function stallPlans(
  c: Context,
  carrier: Player,
  score: Activation
): Activation[] | null {
  const stall = stallOf(c, carrier);
  if (!stall || score.intent.kind !== "score") return null;
  const escape = pressure(c, carrier) + stall.reply;
  const now = score.value - score.intent.route.chance * escape;
  const { park, hold } = stall;
  if (now >= Math.max(park?.value ?? -Infinity, hold)) return null;
  if (!park || park.value <= hold) return [];
  return [
    {
      player: carrier,
      action: "move",
      intent: { kind: "carrier", route: park.route },
      tier: tierFor(park.route.chance, c.w.safeMove, "carrier"),
      value: park.value - hold,
      rolls: park.route.rolls,
    },
  ];
}

function endZoneRoute(c: Context, from: Square, mate: Player): Route | null {
  const { board, w } = c;
  let best: Route | null = null;
  for (const route of c.moveRoutes(mate).values()) {
    const range = PassController.rangeValue(from, route.to);
    if (toGoal(board, route.to) !== 0 || range === null || range > 2) continue;
    if (
      gamble(c, route, w.touchdown * 0.4) <= 0 ||
      board.marks.getUint8(key(route.to)) > 0
    )
      continue;
    if (!best || route.chance > best.chance) best = route;
  }
  return best;
}

export function ballMates(c: Context, carrier: Player): Player[] {
  return c.board.ours.filter(
    (mate) =>
      mate.id !== carrier.id &&
      standing(mate) &&
      canCarry(mate) &&
      carriedBy(c.board, mate) === undefined
  );
}

export function deepReceiverActivations(
  c: Context,
  carrier: Player
): Activation[] {
  const { board, w } = c;
  if (!c.available.get(carrier.id)?.has("pass")) return [];
  const from = carrier.gridPosition;
  const out: Activation[] = [];
  for (const mate of ballMates(c, carrier)) {
    if (!c.available.get(mate.id)?.has("move")) continue;
    if (toGoal(board, mate.gridPosition) === 0) continue;
    const best = endZoneRoute(c, from, mate);
    if (!best) continue;
    out.push({
      player: mate,
      action: "move",
      intent: {
        kind: "reposition",
        role: "receiver",
        route: best,
        partner: carrier,
      },
      tier: "handoff",
      value: gamble(c, best, w.touchdown * 0.4),
      rolls: best.rolls,
    });
  }
  return [...out].sort((a, b) => b.value - a.value).slice(0, 1);
}

export function approachTo(
  carrier: Player,
  mate: Player,
  routes: Map<number, Route>
): Route | null | undefined {
  if (distance(carrier.gridPosition, mate.gridPosition) === 1) return null;
  return neighbours(mate.gridPosition)
    .map((s) => routes.get(key(s)))
    .filter((r): r is Route => !!r)
    .sort((a, b) => b.chance - a.chance)[0];
}

interface TransferChanceArgs {
  c: Context;
  carrier: Player;
  mate: Player;
  approach: Route | null;
  transfer: readonly RollTarget[];
  catchRoll: number;
  finish?: Route | null;
}

function transferOutcome({
  c,
  carrier,
  mate,
  approach,
  transfer,
  catchRoll,
  finish = null,
}: TransferChanceArgs): Outcome {
  return sequenceOutcome(
    [
      { player: carrier, rolls: [...(approach?.rolls ?? []), ...transfer] },
      {
        player: mate,
        rolls: [{ kind: "catch", target: catchRoll }, ...(finish?.rolls ?? [])],
      },
    ],
    c.teamReroll,
    (player, skill) =>
      c.board.gs.getRerollArbiter().skillRerollAvailable(player, skill)
  );
}

function scoringTransfer(
  legs: TransferChanceArgs,
  reached: Outcome
): Outcome {
  const { c, mate } = legs;
  if (toGoal(c.board, mate.gridPosition) === 0) return reached;
  let best: Outcome | undefined;
  for (const finish of c.routes(mate).values()) {
    if (toGoal(c.board, finish.to) !== 0) continue;
    const run = transferOutcome({ ...legs, finish });
    if (!best || run.success > best.success) best = run;
  }
  return best ?? { success: IMPOSSIBLE, held: reached.held };
}

interface HandoffToArgs {
  c: Context;
  carrier: Player;
  mate: Player;
  routes: Map<number, Route>;
  carrierReach: number;
  escape: number;
}

function handoffTo({
  c,
  carrier,
  mate,
  routes,
  carrierReach,
  escape,
}: HandoffToArgs): Activation | null {
  const { board, w } = c;
  const scoreChance = scoreChanceOf(c, mate);
  const earned = (w.lane > 0 ? 0 : w.point) * POINTS["hand-off"];
  const progress =
    (carrierReach - bestReach(c, mate)) * w.advance * c.urgency +
    spaceGain(c, carrier, mate) +
    handoverPace(c, carrier, mate) +
    earned;
  if (insufficientProgress(c, scoreChance, progress - (earned > 0 ? 0 : w.advance * 2), earned))
    return null;
  const target = catchTarget(
    mate,
    board.theirs,
    board.gs.getState(),
    "handoff"
  );

  const approach = approachTo(carrier, mate, routes);
  if (approach === undefined) return null;
  const legs = { c, carrier, mate, approach, transfer: [], catchRoll: target };
  const reached = transferOutcome(legs);
  const scoring = scoreChance > 0;
  const result = scoring ? scoringTransfer(legs, reached) : reached;
  const chance = result.success;
  const gain = scoring ? w.touchdown : progress;
  return {
    player: carrier,
    action: "handoff",
    intent: { kind: "handoff", to: mate, route: approach, launcher: null },
    tier: tierFor(chance, scoring ? w.safeScore : w.safeMove, "handoff"),
    value:
      transferValue(c, carrier, {
        scoring,
        chance,
        escape,
        progress: gain,
        reach: reached.success,
        held: result.held,
      }) +
      (scoring ? reached.success * earned : 0) -
      1,
    rolls: [...(approach?.rolls ?? []), { kind: "catch", target }],
  };
}

export function handoffActivations(c: Context, carrier: Player): Activation[] {
  if (!c.available.get(carrier.id)?.has("handoff")) return [];
  const out: Activation[] = [];
  const routes = c.routes(carrier);
  const carrierReach = bestReach(c, carrier);
  const escape = pressure(c, carrier);
  for (const mate of ballMates(c, carrier)) {
    if (!c.available.has(mate.id)) continue;
    const handoff = handoffTo({
      c: c,
      carrier: carrier,
      mate: mate,
      routes: routes,
      carrierReach: carrierReach,
      escape: escape,
    });
    if (handoff) out.push(withAnimosity(handoff, carrier, mate));
  }
  return out;
}

interface Throw {
  route: Route | null;
  chance: number;
  held: Chance;
  rolls: RollTarget[];
  scoreChance: number;
}

interface BestThrowArgs {
  c: Context;
  carrier: Player;
  throwFrom: (Route | null)[];
  mate: Player;
  catchRoll: number;
  setPiece: boolean;
  scoring: boolean;
}

function priceThrow(args: BestThrowArgs, spot: ThrowSpot): Throw {
  const { c, carrier, mate, catchRoll, scoring } = args;
  const { route, throwRoll, intercepted, strays } = spot;
  const transfer = [passRoll(carrier, throwRoll, strays)];
  const legs = { c, carrier, mate, approach: route, transfer, catchRoll };
  const reached = transferOutcome(legs);
  const finish = scoring ? scoringTransfer(legs, reached) : null;
  const stoppedAfterCatch = finish ? finish.held - reached.held : 0;
  return {
    route,
    chance: reached.success * intercepted,
    held: reached.held + intercepted * stoppedAfterCatch,
    rolls: [
      ...(route?.rolls ?? []),
      ...transfer,
      { kind: "catch", target: catchRoll },
    ],
    scoreChance: finish ? finish.success * intercepted : 0,
  };
}

export function bestThrow(args: BestThrowArgs): Throw | null {
  let best: Throw | null = null;
  for (const spot of throwSpots(args, args.throwFrom)) {
    const thrown = priceThrow(args, spot);
    if (betterThrow(best, thrown.chance, thrown.scoreChance)) best = thrown;
  }
  return best;
}

interface PassToArgs {
  c: Context;
  carrier: Player;
  mate: Player;
  throwFrom: (Route | null)[];
  carrierReach: number;
  escape: number;
}

function passTo(args: PassToArgs): Activation | null {
  const { c, carrier, mate, carrierReach } = args;
  const { board, w } = c;

  const inEndZone = toGoal(board, mate.gridPosition) === 0;
  if (!inEndZone && !c.available.has(mate.id)) return null;
  const scoreChance = inEndZone ? 1 : scoreChanceOf(c, mate);
  const earned = (w.lane > 0 ? 0 : w.point) * POINTS.completion;
  const progress =
    (carrierReach - bestReach(c, mate)) * w.advance * c.urgency +
    spaceGain(c, carrier, mate) +
    handoverPace(c, carrier, mate) +
    earned;
  if (insufficientProgress(c, scoreChance, progress - (earned > 0 ? 0 : w.advance * 4), earned))
    return null;
  const passes = setPieceCards(c).flatMap(
    (setPiece) =>
      pricedPass({ ...args, scoring: scoreChance > 0, progress }, setPiece) ??
      []
  );
  return bestBy(passes, (pass) => pass.value) ?? null;
}

interface PricedPassArgs extends PassToArgs {
  scoring: boolean;
  progress: number;
}

function pricedPass(
  { c, carrier, mate, throwFrom, escape, scoring, progress }: PricedPassArgs,
  setPiece: boolean
): Activation | null {
  const { w } = c;
  const catchRoll = catchRollFor(c, mate, setPiece);
  const best = bestThrow({
    c,
    carrier,
    throwFrom,
    mate,
    catchRoll,
    setPiece,
    scoring,
  });
  if (!best) return null;
  const chance = scoring ? best.scoreChance : best.chance;
  const reach = best.chance;
  const outcome = { scoring, chance, escape, progress, reach, held: best.held };
  return {
    player: carrier,
    action: "pass",
    intent: {
      kind: "pass",
      to: mate,
      route: best.route,
      setPiece,
      hailMary: false,
    },
    tier: tierFor(chance, scoring ? w.safeScore : w.safeMove, "handoff"),
    value:
      transferValue(c, carrier, outcome) +
      (scoring && w.lane === 0 ? reach * w.point * POINTS.completion : 0) -
      2 -
      (setPiece ? w.setPiece : 0),
    rolls: best.rolls,
  };
}

export function passActivations(c: Context, carrier: Player): Activation[] {
  if (!c.available.get(carrier.id)?.has("pass")) return [];
  const throwFrom = throwSquares(c, carrier);
  const carrierReach = bestReach(c, carrier);
  const escape = pressure(c, carrier);
  const out: Activation[] = [];
  for (const mate of ballMates(c, carrier)) {
    const pass = passTo({
      c: c,
      carrier: carrier,
      mate: mate,
      throwFrom: throwFrom,
      carrierReach: carrierReach,
      escape: escape,
    });
    if (pass) out.push(withAnimosity(pass, carrier, mate));
  }
  return out;
}

export const throwSquares = (c: Context, carrier: Player): (Route | null)[] => [
  null,
  ...c.plainRoutes(carrier).values(),
];

function sidelineCost(edge: number, w: Weights): number {
  if (activeLayout().walledSidelines) return edge === 0 ? w.wallSide : 0;
  if (edge === 0) return w.sideline;
  return edge === 1 ? w.sideline / 3 : 0;
}

function carrierMoveRoutes(
  c: Context,
  carrier: Player,
  routes: Route[]
): Route[] {
  const { board } = c;
  const from = carrier.gridPosition;
  const maxBack = board.marks.getUint8(key(from)) > 0 ? 2 : 0;
  return routes.filter(
    (route) =>
      toGoal(board, route.to) !== 0 &&
      toGoal(board, route.to) - toGoal(board, from) <= maxBack
  );
}

function insufficientProgress(
  c: Context,
  scoring: number,
  progress: number,
  earned: number
): boolean {
  const late = c.board.turnsLeft === 0 && earned === 0;
  return scoring === 0 && (late || progress < 0);
}

function betterThrow(
  best: Throw | null,
  chance: number,
  scoreChance: number
): boolean {
  return (
    !best ||
    scoreChance > best.scoreChance ||
    (scoreChance === best.scoreChance && chance > best.chance)
  );
}

function improvesMove(move: CarrierMove, value: number): boolean {
  return value > (move?.value ?? 0);
}

interface TransferOutcome {
  scoring: boolean;
  chance: number;
  escape: number;
  progress: number;
  reach: number;

  held?: Chance;
}

function transferValue(
  c: Context,
  player: Player,
  outcome: TransferOutcome
): number {
  const { scoring, chance, escape, progress, reach, held = 0 } = outcome;
  if (scoring)
    return (
      scoringValue({ c, chance, player, ballLoss: c.w.ballLoss, held }) +
      chance * escape
    );
  return (
    gamble(c, chance, progress) +
    held * (c.turnover + c.w.ownDown) -
    (1 - reach - held) * c.w.ballLoss
  );
}
