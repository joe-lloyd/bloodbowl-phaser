import {
  type Board,
  type FieldPlayer as Player,
  type Square,
  canCarry,
  key,
  mapBalls,
  neighbours,
  projectBoard,
  standing,
} from "./board";
import { type Context, context, tierFor } from "./activationContext";
import type { Activation } from "./activations";
import {
  carrierActivations,
  carrierSquare,
  paceWorth,
} from "./ballActivations";
import { nextTurnReach } from "./latePlans";
import { type Route, routesFor } from "./routes";
import { SkillType, hasSkill } from "../../types/Skills";

function droppedAt(board: Board, carrier: Player, at: Square): Board {
  return {
    ...board,
    balls: mapBalls(board, (ball) =>
      ball.kind === "carried" && ball.carrier.id === carrier.id
        ? { id: ball.id, kind: "loose", at }
        : ball
    ),
  };
}

function pickedUpAt(board: Board, mate: Player, at: Square): Board {
  const moved = projectBoard(board, [{ player: mate, at }]);
  const holder = moved.ours.find((p) => p.id === mate.id) ?? mate;
  return {
    ...moved,
    balls: mapBalls(moved, (ball) =>
      ball.kind === "loose" && key(ball.at) === key(at)
        ? { id: ball.id, kind: "carried", at, carrier: holder }
        : ball
    ),
  };
}

function freeSquare(board: Board, at: Square): boolean {
  return (
    board.occupant[key(at)] === undefined &&
    board.balls.every((ball) => ball.kind === "none" || key(ball.at) !== key(at))
  );
}

interface Pickup {
  after: Context;
  mate: Player;
  at: Square;
  route: Route;
}

function runOn({ after, mate, at, route }: Pickup): Context {
  const board = pickedUpAt(after.board, mate, at);
  const holder = board.ours.find((p) => p.id === mate.id) ?? mate;
  const held = context({ board, w: after.w, available: after.available });
  const run = routesFor({ board, player: holder, extraUsed: route.path.length });
  return {
    ...held,
    routes: (p) => (p.id === mate.id ? run : after.routes(p)),
    plainRoutes: (p) => (p.id === mate.id ? run : after.plainRoutes(p)),
  };
}

function heldValue(c: Context, carrier: Player, pickup: Pickup): number {
  const held = runOn(pickup);
  const holder = held.board.ours.find((p) => p.id === pickup.mate.id) ?? pickup.mate;
  const plans = carrierActivations(held, holder);
  const score = plans.find((plan) => plan.intent.kind === "score");
  const move = Math.max(0, ...plans.filter((plan) => plan !== score).map((plan) => plan.value));
  const handed =
    carrierSquare(held, pickup.at, holder) -
    carrierSquare(c, carrier.gridPosition, carrier) +
    move +
    paceWorth(c, nextTurnReach(pickup.mate) - nextTurnReach(carrier));
  return Math.max(handed, score?.value ?? -Infinity);
}

function pickups(c: Context, carrier: Player, at: Square): Pickup[] {
  const available = new Map(c.available);
  available.delete(carrier.id);
  const after = context({ board: droppedAt(c.board, carrier, at), w: c.w, available });
  return c.board.ours.flatMap((mate) => {
    if (mate.id === carrier.id || !standing(mate) || !canCarry(mate)) return [];
    if (!available.get(mate.id)?.has("move")) return [];
    const route = after.routes(mate).get(key(at));
    return route ? { after, mate, at, route } : [];
  });
}

interface Drop {
  c: Context;
  carrier: Player;
  keep: number;
}

function dropFor({ c, carrier, keep }: Drop, at: Square): Activation | null {
  let best: Activation | null = null;
  for (const pickup of pickups(c, carrier, at)) {
    const { chance } = pickup.route;
    const value =
      chance * heldValue(c, carrier, pickup) -
      (1 - chance) * (c.turnover + c.w.ballLoss);
    if (value <= keep || (best && value <= best.value)) continue;
    best = {
      player: carrier,
      action: "move",
      intent: { kind: "fumblerooski", aim: at, receiver: pickup.mate },
      tier: tierFor(chance, c.w.safeMove, "handoff"),
      value,
      rolls: [],
    };
  }
  return best;
}

export function fumblerooskiActivations(
  c: Context,
  carrier: Player
): Activation[] {
  const actions = c.available.get(carrier.id);
  if (
    !c.skillPlans ||
    !hasSkill(carrier.skills, SkillType.FUMBLEROOSKI) ||
    !actions?.has("move") ||
    actions.has("handoff")
  )
    return [];
  const keep = Math.max(
    0,
    ...carrierActivations(c, carrier).map((plan) => plan.value)
  );
  return neighbours(carrier.gridPosition)
    .filter((at) => freeSquare(c.board, at))
    .flatMap((at) => dropFor({ c, carrier, keep }, at) ?? []);
}
