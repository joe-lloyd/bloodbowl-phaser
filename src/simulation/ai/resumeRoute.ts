import type { Intent } from "./activations";
import { context as activationContext } from "./activationContext";
import {
  type Board,
  type FieldPlayer as Player,
  carriedBy,
  focusBall,
  key,
} from "./board";
import { rerollsFor } from "./chance";
import { FoundRoute, withRerolls } from "./foundRoute";
import { rolledNothingFrom, routeAlong } from "./routes";
import type { Weights } from "./weights";
import type { SkillType } from "../../types/Skills";

export type TravelIntent = Extract<Intent, { kind: "reposition" | "score" | "carrier" }>;

interface ResumeRouteArgs {
  board: Board;
  w: Weights;
  actor: Player;
  intent: TravelIntent;
  skillPlans: boolean;
}

function followedRoute({ board, actor, intent }: ResumeRouteArgs) {
  const stored = intent.route;
  if (!(stored instanceof FoundRoute)) return null;
  const { walk, first, end } = stored;
  const at = walk.trail.subarray(first, end).indexOf(key(actor.gridPosition));
  const from = at === 0 ? walk.start : walk.trail[first + at - 1];
  if (at === -1 || from === undefined || from < 0) return null;
  if (!rolledNothingFrom(board, actor, from)) return null;
  const route = routeAlong(board, actor, { stored, after: first + at + 1 });
  const arbiter = board.gs.getRerollArbiter();
  if (!route || intent.kind === "reposition" || !arbiter.teamRerollAvailable(board.us))
    return route;
  const available = (skill: SkillType) =>
    arbiter.skillRerollAvailable(actor, skill);
  return withRerolls(route, rerollsFor({ player: actor, teamReroll: true, available }));
}

function replannedRoute({ board, w, actor, intent, skillPlans }: ResumeRouteArgs) {
  const c = activationContext({ board, w, available: new Map(), skillPlans });
  const routes =
    intent.kind === "reposition" ? c.plainRoutes(actor) : c.routes(actor);
  return routes.get(key(intent.route.to));
}

export function resumedRoute(args: ResumeRouteArgs) {
  const held = carriedBy(args.board, args.actor);
  const resumed = held ? { ...args, board: focusBall(args.board, held.id) } : args;
  return followedRoute(resumed) ?? replannedRoute(resumed);
}
