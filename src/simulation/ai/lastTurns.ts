import { type FieldPlayer as Player } from "./board";
import { passTarget, throwConditions } from "../../game/rules/rollPreview";
import { isOnPitch } from "../../game/rules/pitchSquares";
import { weatherEffects } from "../../game/rules/weather";
import { SkillType, hasSkill } from "../../types/Skills";
import {
  type Square,
  canCarry,
  carriedBy,
  carrierOf,
  distance,
  key,
  sidelineGap,
  toGoal,
} from "./board";
import { type RollTarget, passRoll, sequenceOutcome } from "./chance";
import { passRange } from "./passRange";
import { type Route } from "./routes";
import {
  type Context,
  gamble,
  scoreChanceOf,
  tierFor,
} from "./activationContext";
import type { Activation } from "./activations";
import {
  ballMates,
  bestThrow,
  passActivations,
  throwSquares,
} from "./ballActivations";
import { catchRollFor, setPieceCards } from "./setPieceRolls";
import { nextTurnReach, scoringValue } from "./latePlans";

const HAIL_MARY_SCATTERS = 3;

const FUMBLES_UNDER_PA = 1;

const SCATTER_STEPS = [-1, 0, 1]
  .flatMap((dx) => [-1, 0, 1].map((dy) => ({ dx, dy })))
  .filter(({ dx, dy }) => dx !== 0 || dy !== 0);

interface Landing {
  at: Square;
  chance: number;
}

interface Delivery {
  chance: number;
  held: number;
  cost: number;
}

interface Thrown {
  chance: number;
  held: number;
  rolls: RollTarget[];
}

const throwsNow = (c: Context, carrier: Player) =>
  c.available.get(carrier.id)?.has("pass") === true;

const throws = (c: Context, carrier: Player) =>
  carrier.stats.PA > 0 &&
  (c.board.turnsLeft === 0
    ? throwsNow(c, carrier)
    : !hasSkill(carrier.skills, SkillType.MY_BALL));

function runInChance(c: Context, carrier: Player): number {
  const { board } = c;
  const inRange = (at: Square) => toGoal(board, at) <= nextTurnReach(carrier);
  if (inRange(carrier.gridPosition)) return 1;
  let best = 0;
  for (const route of c.routes(carrier).values())
    if (inRange(route.to)) best = Math.max(best, route.chance);
  return best;
}

function lastTurnsCarrier(c: Context): Player | null {
  const carrier = carrierOf(c.board);
  if (carrier?.teamId !== c.board.us || c.board.turnsLeft > 1) return null;
  if (c.board.turnsLeft === 0 && scoreChanceOf(c, carrier) > 0) return null;
  return throws(c, carrier) ? carrier : null;
}

const ownRun = (c: Context, carrier: Player) =>
  c.w.lastSetup * c.w.touchdown * runInChance(c, carrier);

const receiverDepth = (c: Context) => (c.board.turnsLeft === 0 ? 0 : 1);

const receiverSquare = (c: Context, at: Square) =>
  toGoal(c.board, at) <= receiverDepth(c) &&
  (c.board.turnsLeft === 0 || sidelineGap(c.board, at) > 0);

function scatterOnce(spread: readonly Landing[]): Landing[] {
  const next = new Map<number, Landing>();
  for (const { at, chance } of spread)
    for (const { dx, dy } of SCATTER_STEPS) {
      const to = { x: at.x + dx, y: at.y + dy };
      if (!isOnPitch(to)) continue;
      const before = next.get(key(to))?.chance ?? 0;
      next.set(key(to), {
        at: to,
        chance: before + chance / SCATTER_STEPS.length,
      });
    }
  return [...next.values()];
}

function staysOn(aim: Square): number {
  let spread: Landing[] = [{ at: aim, chance: 1 }];
  for (let i = 0; i < HAIL_MARY_SCATTERS; i++) spread = scatterOnce(spread);
  return spread.find(({ at }) => key(at) === key(aim))?.chance ?? 0;
}

function mayHailMary(c: Context, carrier: Player): boolean {
  const { passTypes } = weatherEffects(c.board.gs.getState().weather);
  return (
    hasSkill(carrier.skills, SkillType.HAIL_MARY_PASS) &&
    passTypes.includes("Long Bomb")
  );
}

function hailMary(c: Context, carrier: Player, mate: Player): Thrown {
  const { board } = c;
  const range = board.gs
    .getPassController()
    .measureRange(carrier.gridPosition, mate.gridPosition, true);
  const fumbleLine = {
    ...carrier,
    stats: { ...carrier.stats, PA: FUMBLES_UNDER_PA },
  };
  const conditions = throwConditions(board.gs.getState(), carrier, range.type);
  const throwRoll = passRoll(
    carrier,
    passTarget(fumbleLine, board.theirs, conditions, range)
  );
  const catchRoll = {
    kind: "catch" as const,
    target: catchRollFor(c, mate, false),
  };
  const outcome = sequenceOutcome(
    [
      { player: carrier, rolls: [throwRoll] },
      { player: mate, rolls: [catchRoll] },
    ],
    c.teamReroll,
    (player, skill) =>
      board.gs.getRerollArbiter().skillRerollAvailable(player, skill)
  );
  return {
    chance: staysOn(mate.gridPosition) * outcome.success,
    held: outcome.held,
    rolls: [throwRoll, catchRoll],
  };
}

const inRuler = (
  throwFrom: readonly (Route | null)[],
  carrier: Player,
  at: Square
) =>
  throwFrom.some(
    (route) => passRange(route?.to ?? carrier.gridPosition, at) !== null
  );

function nextTurnThrow(carrier: Player, at: Square): Route {
  let from = carrier.gridPosition;
  for (let step = 0; step < carrier.stats.MA && distance(from, at) > 1; step++)
    from = {
      x: from.x + Math.sign(at.x - from.x),
      y: from.y + Math.sign(at.y - from.y),
    };
  return { to: from, path: [], squares: 0, rolls: [], chance: 1 };
}

const throwsFor = (c: Context, carrier: Player, at: Square) =>
  c.board.turnsLeft === 0
    ? throwSquares(c, carrier)
    : [nextTurnThrow(carrier, at)];

function deliveries(c: Context, carrier: Player, mate: Player): Delivery[] {
  const throwFrom = throwsFor(c, carrier, mate.gridPosition);
  const scoring = toGoal(c.board, mate.gridPosition) === 0;
  const thrown: Delivery[] = [];
  for (const setPiece of setPieceCards(c)) {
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
    const cost = setPiece ? c.w.setPiece : 0;
    if (best) thrown.push({ chance: best.chance, held: best.held, cost });
  }
  if (thrown.length > 0 || !mayHailMary(c, carrier)) return thrown;
  const { chance, held } = hailMary(c, carrier, mate);
  return [{ chance, held, cost: 0 }];
}

function deliveryGain(c: Context, carrier: Player, mate: Player): number {
  const { w } = c;
  const gains = deliveries(c, carrier, mate).map((d) =>
    c.board.turnsLeft > 0
      ? w.lastSetup * (d.chance * w.touchdown - d.cost)
      : scoringValue({
          c,
          chance: d.chance,
          player: carrier,
          ballLoss: w.ballLoss,
          held: d.held,
        }) - d.cost
  );
  return Math.max(0, ...gains);
}

function coveredGain(c: Context, carrier: Player): number {
  const ready = ballMates(c, carrier).filter(
    (mate) => toGoal(c.board, mate.gridPosition) <= receiverDepth(c)
  );
  return Math.max(0, ...ready.map((mate) => deliveryGain(c, carrier, mate)));
}

interface ReceiverArgs {
  carrier: Player;
  mate: Player;
  covered: number;
}

function receiverValue(
  c: Context,
  { carrier, mate, covered }: ReceiverArgs,
  route: Route
): number {
  const there = { ...mate, gridPosition: route.to };
  const gain = deliveryGain(c, carrier, there);
  if (c.board.turnsLeft > 0)
    return gamble(c, route.chance, Math.max(0, gain - covered));
  const failed = c.turnover * c.w.lastTurnover + c.w.ownDown;
  return route.chance * gain - (1 - route.chance) * failed;
}

function receiverPlan(c: Context, args: ReceiverArgs): Activation | null {
  const { board, w } = c;
  const { carrier, mate } = args;
  if (toGoal(board, mate.gridPosition) <= receiverDepth(c)) return null;
  let best: Activation | null = null;
  for (const route of c.plainRoutes(mate).values()) {
    if (!receiverSquare(c, route.to)) continue;
    const value = receiverValue(c, args, route);
    if (value <= (best?.value ?? 0)) continue;
    best = {
      player: mate,
      action: "move",
      intent: {
        kind: "reposition",
        role: "deep",
        route,
        ...(board.turnsLeft === 0 && { partner: carrier }),
      },
      tier: tierFor(route.chance, w.safeMove, "handoff"),
      value,
      rolls: route.rolls,
    };
  }
  return best;
}

const runners = (c: Context, carrier: Player) =>
  c.board.ours.filter(
    (mate) =>
      mate.id !== carrier.id &&
      canCarry(mate) &&
      carriedBy(c.board, mate) === undefined &&
      c.available.get(mate.id)?.has("move") === true
  );

export function lastTurnReceivers(c: Context): Activation[] {
  const carrier = lastTurnsCarrier(c);
  if (!carrier) return [];
  const covered =
    c.board.turnsLeft === 0
      ? 0
      : Math.max(coveredGain(c, carrier), ownRun(c, carrier));
  return runners(c, carrier).flatMap(
    (mate) => receiverPlan(c, { carrier, mate, covered }) ?? []
  );
}

function hailMaryPasses(c: Context, carrier: Player): Activation[] {
  if (lastTurnsCarrier(c)?.id !== carrier.id || c.board.turnsLeft > 0)
    return [];
  if (!mayHailMary(c, carrier)) return [];
  const throwFrom = throwSquares(c, carrier);
  return ballMates(c, carrier).flatMap((mate): Activation[] => {
    const at = mate.gridPosition;
    if (toGoal(c.board, at) > 0 || inRuler(throwFrom, carrier, at)) return [];
    const { chance, held, rolls } = hailMary(c, carrier, mate);
    return [
      {
        player: carrier,
        action: "pass",
        intent: {
          kind: "pass",
          to: mate,
          route: null,
          setPiece: false,
          hailMary: true,
        },
        tier: "handoff",
        value: scoringValue({
          c,
          chance,
          player: carrier,
          ballLoss: c.w.ballLoss,
          held,
        }),
        rolls,
      },
    ];
  });
}

export const passPlans = (c: Context, carrier: Player): Activation[] => [
  ...passActivations(c, carrier),
  ...hailMaryPasses(c, carrier),
];
