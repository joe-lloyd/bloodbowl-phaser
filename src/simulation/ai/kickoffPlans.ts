import type { ActionType } from "../../types/events";
import type { Activation } from "./activations";
import {
  blitzActivations,
  blockActivations,
  blitzReach,
  blockFrom,
} from "./blockActivations";
import { type FieldPlayer as Player, canCarry, distance, key } from "./board";
import { gatePriced } from "./gateActivations";
import { forActivation } from "./activationContext";
import {
  type KickoffGround,
  likelyReceivers,
  teamSquares,
  underSquare,
} from "./kickoffGround";
import { type RoleSquare, repositionActivation } from "./repositionActivations";

const BALL_SIDE = 3;

interface PlanArgs {
  ground: KickoffGround;
  player: Player;
  actions: ReadonlySet<ActionType>;
  squares: readonly RoleSquare[];
}

function nearTheKick(ground: KickoffGround, target: Player): boolean {
  const { landing } = ground;
  const close = landing && distance(target.gridPosition, landing) <= BALL_SIDE;
  return !!close || likelyReceivers(ground).some(({ id }) => id === target.id);
}

function pricedHit(ground: KickoffGround, plan: Activation): Activation {
  const { c, kicking } = ground;
  const { intent, player } = plan;
  if (intent.kind !== "blitz" && intent.kind !== "block") return plan;
  if (!kicking || !nearTheKick(ground, intent.target)) return plan;
  const route = intent.kind === "blitz" ? intent.route : null;
  const from = route ? route.to : player.gridPosition;
  const reach =
    intent.kind === "blitz" ? blitzReach({ board: c.board, player, route }) : 1;
  const { knockdown } = blockFrom({
    c,
    attacker: player,
    target: intent.target,
    from,
    blitz: intent.kind === "blitz",
  });
  return { ...plan, value: plan.value + reach * knockdown * c.w.cageBreak };
}

function rawPlans({ ground, player, actions, squares }: PlanArgs) {
  const { c, landing } = ground;
  const out: Activation[] = [];
  const underTheBall = landing && key(player.gridPosition) === key(landing);
  if (underTheBall && actions.has("move") && canCarry(player)) return out;
  if (actions.has("move"))
    out.push(
      ...repositionActivation(c, player, [
        ...squares,
        ...underSquare(ground, player),
      ])
    );
  if (actions.has("blitz")) out.push(...blitzActivations(c, player));
  if (actions.has("block")) out.push(...blockActivations(c, player));
  return out;
}

export function playerPlans(args: PlanArgs): Activation[] {
  const { c } = args.ground;
  return gatePriced(
    c,
    rawPlans(args).map((plan) => pricedHit(args.ground, plan))
  )
    .filter((plan) => plan.value > 0)
    .sort((a, b) => b.value - a.value);
}

const isHit = ({ action }: Activation) => action !== "move";

function endSquare({ intent }: Activation): number | null {
  return "route" in intent && intent.route ? key(intent.route.to) : null;
}

export function withTurnLeft(
  ground: KickoffGround,
  player: Player,
  lost: number
): KickoffGround {
  return { ...ground, c: forActivation(ground.c, player, lost) };
}

export const aloneValue = (args: PlanArgs): number =>
  Math.max(
    0,
    ...playerPlans({
      ...args,
      ground: withTurnLeft(args.ground, args.player, 0),
    }).map((plan) => plan.value)
  );

interface PoolArgs {
  ground: KickoffGround;
  chosen: readonly Activation[];
  squares: RoleSquare[];
  left: number;
}

function pool({ ground, chosen, squares, left }: PoolArgs): Activation[] {
  const { board, available } = ground.c;
  const blitzed = chosen.some((element) => isHit(element));
  const fits = (plan: Activation) =>
    (!blitzed || !isHit(plan)) && chosen.every((c) => !sharesSquare(c, plan));
  const players = board.ours.filter((p) =>
    chosen.every(({ player }) => player.id !== p.id)
  );
  const argsOf = (player: Player) => ({
    ground,
    player,
    actions: available.get(player.id) ?? new Set<ActionType>(),
    squares,
  });
  const alone = new Map(players.map((p) => [p.id, aloneValue(argsOf(p))]));
  return players.flatMap((player) => {
    const lost = [...alone]
      .filter(([id]) => id !== player.id)
      .map(([, value]) => value)
      .sort((a, b) => b - a)
      .slice(0, Math.max(0, left - 1))
      .reduce((sum, value) => sum + value, 0);
    const args = { ...argsOf(player), ground: withTurnLeft(ground, player, lost) };
    return playerPlans(args).filter((plan) => fits(plan));
  });
}

export function teamPlans(ground: KickoffGround, limit: number): Activation[] {
  const chosen: Activation[] = [];
  let squares = teamSquares(ground);
  while (chosen.length < limit) {
    const options = pool({ ground, chosen, squares, left: limit - chosen.length });
    let best: Activation | null = null;
    for (const plan of options) {
      if (!(best && best.value >= plan.value)) best = plan;
    }
    if (!best) break;
    chosen.push(best);
    const taken = endSquare(best);
    squares = squares.filter(({ at }) => key(at) !== taken);
  }
  return [...chosen].sort((a, b) => Number(isHit(a)) - Number(isHit(b)));
}

function sharesSquare(a: Activation, b: Activation): boolean {
  const at = endSquare(a);
  return at !== null && at === endSquare(b);
}
