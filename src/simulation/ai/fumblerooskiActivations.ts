import { availableWithout } from "./available";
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
  animosityPasses,
  carrierActivations,
  carrierSquare,
  paceWorth,
  stalls,
} from "./ballActivations";
import { d6, withReroll } from "./chance";
import { catchTarget, pickupTarget } from "../../game/rules/rollPreview";
import { stallingHitsOn } from "../../game/rules/stalling";
import { maySpend } from "../../game/rules/turnSpend";
import { activeRules } from "../../game/variants/activeMatch";
import { nextTurnReach } from "./latePlans";
import { routesFor } from "./routes";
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

interface Holding {
  after: Context;
  mate: Player;
  at: Square;
  used: number;
}

function heldContext({ after, mate, at, used }: Holding) {
  const board = pickedUpAt(after.board, mate, at);
  const holder = board.ours.find((p) => p.id === mate.id) ?? mate;
  const held = context({ board, w: after.w, available: after.available });
  const run = routesFor({ board, player: holder, extraUsed: used });
  return {
    holder,
    held: {
      ...held,
      routes: (p: Player) => (p.id === mate.id ? run : after.routes(p)),
      plainRoutes: (p: Player) => (p.id === mate.id ? run : after.plainRoutes(p)),
    },
  };
}

function crowdCost(c: Context, holder: Player): number {
  if (!stalls(c, holder)) return 0;
  const hitsOn = stallingHitsOn(
    activeRules().stallingPenalty,
    c.board.gs.getState().turn.turnNumber
  );
  return d6(hitsOn) * (c.w.ballLoss + c.w.ownDown);
}

function holdingValue(c: Context, carrier: Player, holding: Holding): number {
  const { holder, held } = heldContext(holding);
  const plans = carrierActivations(held, holder);
  const score = plans.find((plan) => plan.intent.kind === "score");
  const move = Math.max(0, ...plans.filter((plan) => plan !== score).map((plan) => plan.value));
  const handed =
    carrierSquare(held, holding.at, holder) -
    carrierSquare(c, carrier.gridPosition, carrier) +
    move -
    crowdCost(held, holder) +
    paceWorth(c, nextTurnReach(holding.mate) - nextTurnReach(carrier));
  return Math.max(handed, score?.value ?? -Infinity);
}

const mayHandOff = (c: Context, carrier: Player) =>
  c.available.get(carrier.id)?.has("handoff") === true &&
  maySpend(c.board.gs.getState().turn.spend, { kind: "handoff" });

const transfer = (c: Context, chance: number, held: number) =>
  chance * held - (1 - chance) * (c.turnover + c.w.ballLoss);

function catchChance(c: Context, carrier: Player, mate: Player): number {
  const state = c.board.gs.getState();
  const caught = d6(catchTarget(mate, c.board.theirs, state, "handoff"));
  const sure = hasSkill(mate.skills, SkillType.CATCH) ? withReroll(caught) : caught;
  return sure * animosityPasses(carrier, mate);
}

type OwnPlan = (mate: Player) => number;

function handedValue(c: Context, carrier: Player, mate: Player): number {
  if (!mayHandOff(c, carrier)) return -Infinity;
  const available = availableWithout(c.available, carrier.id);
  const after = context({ board: droppedAt(c.board, carrier, mate.gridPosition), w: c.w, available });
  const held = holdingValue(c, carrier, { after, mate, at: mate.gridPosition, used: 0 });
  return transfer(c, catchChance(c, carrier, mate), held);
}

function pickups(c: Context, carrier: Player, at: Square): Holding[] {
  const available = availableWithout(c.available, carrier.id);
  const after = context({ board: droppedAt(c.board, carrier, at), w: c.w, available });
  return c.board.ours.flatMap((mate) => {
    if (mate.id === carrier.id || !standing(mate) || !canCarry(mate)) return [];
    if (!available.get(mate.id)?.has("move")) return [];
    const route = after.routes(mate).get(key(at));
    return route ? { after, mate, at, used: route.path.length } : [];
  });
}

interface Drop {
  c: Context;
  carrier: Player;
  keep: number;
  own: OwnPlan;
}

function dropFor({ c, carrier, keep, own }: Drop, at: Square): Activation | null {
  let best: Activation | null = null;
  for (const holding of pickups(c, carrier, at)) {
    const route = holding.after.routes(holding.mate).get(key(at));
    const chance = route?.chance ?? 0;
    const spent = own(holding.mate);
    const value = transfer(c, chance, holdingValue(c, carrier, holding)) - spent;
    const rival = Math.max(keep, handedValue(c, carrier, holding.mate) - spent);
    if (value <= rival || (best && value <= best.value)) continue;
    best = {
      player: carrier,
      action: "move",
      intent: { kind: "fumblerooski", aim: at, receiver: holding.mate },
      tier: tierFor(chance, c.w.safeMove, "handoff"),
      value,
      rolls: [],
    };
  }
  return best;
}

interface Leave {
  c: Context;
  carrier: Player;
  held: number;
}

function leaveFor({ c, carrier, held }: Leave, at: Square) {
  const cost = crowdCost(c, carrier);
  if (cost === 0) return [];
  const state = c.board.gs.getState();
  const again = d6(pickupTarget(carrier, at, c.board.theirs, state));
  const sure = hasSkill(carrier.skills, SkillType.SURE_HANDS) ? withReroll(again) : again;
  const value = held * sure;
  if (value <= held - cost) return [];
  const leave: Activation = {
    player: carrier,
    action: "move",
    intent: { kind: "fumblerooski", aim: at, receiver: carrier },
    tier: tierFor(sure, c.w.safeMove, "handoff"),
    value,
    rolls: [],
  };
  return [leave];
}

export function fumblerooskiActivations(
  c: Context,
  carrier: Player,
  ownPlan: OwnPlan
): Activation[] {
  if (
    !c.skillPlans ||
    !hasSkill(carrier.skills, SkillType.FUMBLEROOSKI) ||
    !c.available.get(carrier.id)?.has("move")
  )
    return [];
  const held = Math.max(
    0,
    ...carrierActivations(c, carrier).map((plan) => plan.value)
  );
  const keep = held - crowdCost(c, carrier);
  const costs = new Map<string, number>();
  const own = (mate: Player) => {
    let cost = costs.get(mate.id);
    if (cost === undefined) costs.set(mate.id, (cost = ownPlan(mate)));
    return cost;
  };
  return neighbours(carrier.gridPosition)
    .filter((at) => freeSquare(c.board, at))
    .flatMap(
      (at) => dropFor({ c, carrier, keep, own }, at) ?? leaveFor({ c, carrier, held }, at)
    );
}
