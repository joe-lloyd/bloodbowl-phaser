import { availableWithout } from "./available";
import {
  type FieldPlayer as Player,
  carrierOf,
  distance,
  key,
  looseBallKey,
  neighbours,
  standing,
} from "./board";
import {
  type TeamMateMode,
  teamMateModes,
} from "../../game/rules/throwTeammate";
import { teamMateThrowSpent } from "../../game/rules/actionAvailability";
import { SkillType, hasSkill } from "../../types/Skills";
import { type Context, context, gamble } from "./activationContext";
import type { Activation } from "./activations";
import type { Route } from "./routes";
import { gateChance } from "./gateActivations";
import {
  bestLaunch,
  landedBoard,
  landingFor,
  throwable,
} from "./teammateActivations";

function modeLeft(c: Context, mode: TeamMateMode): boolean {
  const turn = c.board.gs.getState().turn;
  return mode === "throw" ? !teamMateThrowSpent(turn) : !turn.hasKickedTeamMate;
}

export const readyThrower = (c: Context, thrower: Player): boolean =>
  standing(thrower) &&
  c.available.has(thrower.id) &&
  teamMateModes(thrower).some((mode) => modeLeft(c, mode));

function feedSquare(c: Context, thrower: Player, mate: Player): Route | null {
  const routes = c.moveRoutes(mate);
  const loose = looseBallKey(c.board);
  let best: Route | null = null;
  for (const at of neighbours(thrower.gridPosition)) {
    const route = routes.get(key(at));
    if (!route || key(at) === loose) continue;
    if (!best || route.chance > best.chance) best = route;
  }
  return best;
}

function feedFor(c: Context, thrower: Player, mate: Player): Activation | null {
  if (
    !throwable(thrower, mate) ||
    !c.available.get(mate.id)?.has("move") ||
    distance(mate.gridPosition, thrower.gridPosition) === 1
  )
    return null;
  const route = feedSquare(c, thrower, mate);
  if (!route) return null;
  const { after, landed } = landedBoard({
    board: c.board,
    mate,
    at: route.to,
    carrying: carrierOf(c.board)?.id === mate.id,
  });
  const available = availableWithout(c.available, mate.id);
  const fed = context({ board: after, w: c.w, available, skillPlans: true });
  const plan = bestLaunch({
    c: fed,
    thrower,
    mate: landed,
    landing: landingFor(fed, landed),
  });
  if (!plan || plan.value <= 0) return null;
  const steady = gateChance(plan, after.ours);
  return {
    player: mate,
    action: "move",
    intent: { kind: "reposition", role: "throw", route, partner: thrower },
    tier: "prepare",
    value: gamble(c, route, steady * plan.value),
    rolls: route.rolls,
  };
}

const launchKind = (mate: Player): number => {
  if (hasSkill(mate.skills, SkillType.SWOOP)) return 2;
  return hasSkill(mate.skills, SkillType.LETHAL_FLIGHT) ? 1 : 0;
};

function feedMates(c: Context, thrower: Player): Player[] {
  const carrier = carrierOf(c.board);
  const gap = (m: Player) => distance(m.gridPosition, thrower.gridPosition);
  const others = c.board.ours
    .filter((m) => m.id !== carrier?.id && throwable(thrower, m))
    .sort(
      (a, b) =>
        launchKind(b) - launchKind(a) || gap(a) - gap(b) || a.id.localeCompare(b.id)
    );
  return [...(carrier ? [carrier] : []), ...others.slice(0, 1)];
}

export function throwFeeds(c: Context): Activation[] {
  if (!c.skillPlans) return [];
  return c.board.ours
    .filter((thrower) => readyThrower(c, thrower))
    .flatMap((thrower) =>
      feedMates(c, thrower).flatMap((mate) => feedFor(c, thrower, mate) ?? [])
    );
}
