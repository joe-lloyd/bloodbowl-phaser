import { type FieldPlayer as Player } from "./board";
import { hasTackleZone, PlayerCondition } from "../../types/Player";
import { hasSkill, SkillType } from "../../types/Skills";
import {
  type Context,
  context,
  gamble,
  scoreChanceOf,
  variantRoot,
} from "./activationContext";
import type { Activation } from "./activations";
import { blockActivations, blitzActivations } from "./blockActivations";
import {
  type Board,
  carrierOf,
  distance,
  key,
  looseBallKey,
  neighbours,
  projectBoard,
  standing,
} from "./board";
import { memoOn, serialOf } from "./boardMemo";
import { d6 } from "./chance";
import { feedingCost, unfedChance } from "./feeding";
import type { Route } from "./routes";

function distractedBoard(board: Board, target: Player): Board {
  const distracted = {
    ...target,
    conditions: [
      ...(target.conditions ?? []),
      { type: PlayerCondition.DISTRACTED },
    ],
  };
  const replace = (p: Player) => (p.id === target.id ? distracted : p);
  const marks = new DataView(board.marks.buffer.slice(board.marks.byteOffset, board.marks.byteOffset + board.marks.byteLength));
  for (const at of neighbours(target.gridPosition))
    marks.setUint8(key(at), marks.getUint8(key(at)) - 1);
  const occupant = [...board.occupant];
  occupant[key(target.gridPosition)] = distracted;
  return {
    ...board,
    theirs: board.theirs.map((p) => replace(p)),
    everyone: board.everyone.map((p) => replace(p)),
    occupant,
    marks,
  };
}

function hitValue(c: Context, player: Player, carrier: Player): number {
  const actions = c.available.get(player.id);
  const hits = [
    ...(actions?.has("block") ? blockActivations(c, player) : []),
    ...(actions?.has("blitz")
      ? blitzActivations(
          c,
          player,
          c.board.theirs.filter((p) => p.id === carrier.id)
        )
      : []),
  ];
  return Math.max(
    0,
    ...hits
      .filter(
        (hit) =>
          (hit.intent.kind === "block" || hit.intent.kind === "blitz") &&
          hit.intent.target.id === carrier.id
      )
      .map((hit) => hit.value)
  );
}

function followupValue(c: Context, gazer: Player): number {
  const carrier = carrierOf(c.board);
  if (!carrier) return 0;
  if (carrier.teamId === c.board.us)
    return c.available.get(carrier.id)?.has("move") && carrier.id !== gazer.id
      ? scoreChanceOf(c, carrier) * c.w.touchdown
      : 0;
  return Math.max(
    0,
    ...c.board.ours
      .filter((p) => p.id !== gazer.id)
      .map((p) => hitValue(c, p, carrier))
  );
}

function gazeRoutes(
  c: Context,
  player: Player,
  target: Player
): (Route | null)[] {
  const routes = c.plainRoutes(player);
  const froms: (Route | null)[] =
    standing(player) && distance(player.gridPosition, target.gridPosition) === 1
      ? [null]
      : [];
  for (const at of neighbours(target.gridPosition)) {
    const route = routes.get(key(at));
    if (
      route &&
      looseBallKey(c.board) !== key(route.to)
    )
      froms.push(route);
  }
  return froms;
}

interface GazePlanArgs {
  c: Context;
  player: Player;
  target: Player;
  route: Route | null;
  baseline: {
    value: number;
    alternative: number;
  };
}

const projectedValues = memoOn<number>();

function projectedValue(
  { c, player, route }: GazePlanArgs,
  target: Player | null
): number {
  const at = route?.to ?? player.gridPosition;
  const victim = target ? key(target.gridPosition) : -1;
  const id = `${String(serialOf(player))}|${String(key(at))}|${String(victim)}`;
  return projectedValues(variantRoot(c) ?? c, id, () => {
    const placed = projectBoard(c.board, [{ player, at }]);
    return followupValue(
      context({
        board: target ? distractedBoard(placed, target) : placed,
        w: c.w,
        available: c.available,
        skillPlans: c.skillPlans,
      }),
      player
    );
  });
}

function gazePlan(args: GazePlanArgs): Activation[] {
  const { c, player, target, route, baseline } = args;
  const at = route?.to ?? player.gridPosition;
  const after = projectedValue(args, target);
  if (after - baseline.value <= 1) return [];
  const before = projectedValue(args, null);
  const gain = after - Math.max(before, baseline.value);
  if (gain <= 1) return [];
  const reach = route?.chance ?? 1;
  const value =
    gamble(
      c,
      reach,
      Math.max(before, baseline.alternative) +
        (1 - unfedChance({ c: c, player: player, action: "gaze", at: at })) *
          d6(3) *
          gain
    ) -
    feedingCost({ c: c, player: player, action: "gaze", at: at }) -
    baseline.alternative;
  return [
    {
      player,
      action: "gaze",
      intent: { kind: "gaze", target, route },
      tier: "prepare",
      value,
      rolls: route?.rolls ?? [],
    },
  ];
}

export function gazeActivations(c: Context, player: Player): Activation[] {
  if (!hasSkill(player.skills, SkillType.HYPNOTIC_GAZE)) return [];
  const carrier = carrierOf(c.board);
  if (!carrier || carrier.id === player.id) return [];
  const alternative = c.available.get(player.id)?.has("block")
    ? Math.max(0, ...blockActivations(c, player).map((a) => a.value))
    : 0;
  const baseline = {
    value: followupValue(c, player),
    alternative,
  };
  return c.board.theirs.filter(hasTackleZone).flatMap((target) =>
    gazeRoutes(c, player, target).flatMap((route) =>
      gazePlan({
        c: c,
        player: player,
        target: target,
        route: route,
        baseline: baseline,
      })
    )
  );
}
