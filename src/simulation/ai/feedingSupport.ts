import { type FieldPlayer as Player } from "./board";
import { type Context, gamble } from "./activationContext";

import { SkillType, hasSkill } from "../../types/Skills";
import { type Activation } from "./activations";
import { carrierActivations } from "./ballActivations";
import {
  type Square,
  carrierOf,
  distance,
  key,
  neighbours,
  standing,
} from "./board";
import { hasBiteSupport, unfedChance } from "./feeding";
import { isThrallLineman } from "../../game/rules/bloodlust";
import type { Route } from "./routes";

interface Feeding {
  vampire: Player;
  action: Activation["action"];
  at: Square;
  path: readonly Square[];
  lost: number;
}

function thrallMoves(
  c: Context,
  thrall: Player,
  { at, path, gain }: { at: Square; path: readonly Square[]; gain: number }
): Activation[] {
  const squares = neighbours(at).filter((square) =>
    path.every((s) => key(s) !== key(square))
  );
  return squares
    .map((square) => c.moveRoutes(thrall).get(key(square)))
    .filter((support): support is Route => support !== undefined)
    .map(
      (support): Activation => ({
        player: thrall,
        action: "move",
        intent: { kind: "reposition", role: "feed", route: support },
        tier: "prepare",
        value: gamble(c, support.chance, gain),
        rolls: support.rolls,
      })
    )
    .filter((plan) => plan.value > 0);
}

function supportAt(c: Context, feeding: Feeding): Activation[] {
  const { vampire, action, at, path, lost } = feeding;
  const failure = unfedChance({ c, player: vampire, action, at });
  if (failure === 0) return [];
  return c.board.ours
    .filter(
      (p) =>
        isThrallLineman(p) &&
        standing(p) &&
        p.id !== vampire.id &&
        c.available.get(p.id)?.has("move")
    )
    .flatMap((thrall) =>
      thrallMoves(c, thrall, { at, path, gain: failure * lost })
    );
}

const supportForRoute = (c: Context, carrier: Player, route: Route) =>
  supportAt(c, {
    vampire: carrier,
    action: "move",
    at: route.to,
    path: route.path,
    lost: c.turnover + c.w.ballLoss,
  });

export function hitFeedingSupport(
  c: Context,
  plans: readonly Activation[],
  turnLeft: (player: Player) => number
): Activation[] {
  if (!c.skillPlans) return [];
  return plans.flatMap((plan) => {
    const { intent, player } = plan;
    if (!hasSkill(player.skills, SkillType.BLOODLUST) || plan.value <= 0)
      return [];
    if (intent.kind !== "block" && intent.kind !== "blitz") return [];
    const route = intent.kind === "blitz" ? intent.route : null;
    return supportAt(c, {
      vampire: player,
      action: plan.action,
      at: route?.to ?? player.gridPosition,
      path: [...(route?.path ?? []), intent.target.gridPosition],
      lost: c.turnover + turnLeft(player),
    });
  });
}

export function feedingSupportActivations(c: Context): Activation[] {
  const carrier = carrierOf(c.board);
  if (
    !c.skillPlans ||
    carrier?.teamId !== c.board.us ||
    !hasSkill(carrier.skills, SkillType.BLOODLUST) ||
    !c.available.get(carrier.id)?.has("move")
  )
    return [];
  return carrierActivations({ ...c, skillPlans: false }, carrier).flatMap(
    (plan) => supportForPlan(c, carrier, plan)
  );
}

function supportForPlan(
  c: Context,
  carrier: Player,
  plan: Activation
): Activation[] {
  if (
    plan.value > 0 &&
    (plan.intent.kind === "carrier" || plan.intent.kind === "score")
  )
    return supportForRoute(c, carrier, plan.intent.route);
  return [];
}

export function holdsFeedingSupport(c: Context, player: Player): boolean {
  const carrier = carrierOf(c.board);
  if (
    !c.skillPlans ||
    !isThrallLineman(player) ||
    carrier?.teamId !== c.board.us ||
    !hasSkill(carrier.skills, SkillType.BLOODLUST) ||
    !c.available.get(carrier.id)?.has("move") ||
    c.board.gs.getMovementUsed(player.id) === 0
  )
    return false;
  return carrierActivations({ ...c, skillPlans: false }, carrier).some(
    (plan) =>
      plan.value > 0 &&
      (plan.intent.kind === "score" || plan.intent.kind === "carrier") &&
      distance(player.gridPosition, plan.intent.route.to) === 1
  );
}

export function hungry(c: Context, player: Player): boolean {
  const active = c.board.gs.getState().activePlayer;
  return (
    c.skillPlans &&
    active?.id === player.id &&
    !!active.bloodlustUnsated &&
    carrierOf(c.board)?.id !== player.id &&
    !hasBiteSupport(c.board, player, player.gridPosition)
  );
}

function feedSquares(c: Context): Square[] {
  const carrier = carrierOf(c.board)?.id;
  return c.board.ours
    .filter((p) => isThrallLineman(p) && p.id !== carrier)
    .flatMap((thrall) => neighbours(thrall.gridPosition));
}

export function feedActivations(c: Context, player: Player): Activation[] {
  if (!hungry(c, player)) return [];
  const routes = c.routes(player);
  return feedSquares(c).flatMap((at) => {
    const route = routes.get(key(at));
    return route
      ? {
            player: player,
            action: "move" as const,
            intent: {
              kind: "reposition" as const,
              role: "feed" as const,
              route,
            },
            tier: "support" as const,
            value: gamble(c, route.chance, c.turnover),
            rolls: route.rolls,
          }
      : [];
  });
}
