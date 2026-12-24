import { availableWithout } from "./available";
import {
  type Board,
  type FieldPlayer as Player,
  type Square,
  canCarry,
  carrierOf,
  distance,
  firstBall,
  key,
  mapBalls,
  projectBoard,
  standing,
} from "./board";
import { isRightStuffEligible } from "../../game/rules/throwTeammate";
import { catchTarget } from "../../game/rules/rollPreview";
import { type Context, context, gamble, tierFor } from "./activationContext";
import type { Activation } from "./activations";
import { type Route, movesLeft, routesFor, withTeamReroll } from "./routes";
import { type RollTarget, sequenceChance } from "./chance";
import { gateChance } from "./gateActivations";
import { memoOn, serialOf } from "./boardMemo";
import { animosityPasses, approachTo } from "./ballActivations";
import { readyThrower } from "./throwFeeds";
import { pickupPace } from "./pickupActivations";
import { finalBallLoss } from "./latePlans";
import { bestLaunch, landingFor, throwable } from "./teammateActivations";

const throwerBeside = (c: Context, mate: Player, actor: Player) =>
  c.board.ours.filter(
    (t) =>
      t.id !== actor.id &&
      readyThrower(c, t) &&
      throwable(t, mate) &&
      distance(t.gridPosition, mate.gridPosition) === 1
  );

const launchable = (c: Context, mate: Player, actor: Player): boolean =>
  mate.id !== actor.id &&
  standing(mate) &&
  canCarry(mate) &&
  isRightStuffEligible(mate) &&
  c.available.has(mate.id) &&
  throwerBeside(c, mate, actor).length > 0;

function holding(board: Board, holder: Player, at: Square): Board {
  const held = { ...holder, gridPosition: at };
  const placed = projectBoard(board, [{ player: holder, at }]);
  const focus = firstBall(board).id;
  const balls = mapBalls(placed, (ball) =>
    ball.id === focus ? { id: ball.id, kind: "carried", at, carrier: held } : ball
  );
  return { ...placed, balls };
}

interface Handover {
  c: Context;
  carrier: Player;
  mate: Player;
  at: Square;
}

interface Launch {
  value: number;
  thrower: Player | null;
}

const launches = memoOn<Launch>();

const launchWorth = (handover: Handover): Launch =>
  launches(
    handover.c.board,
    [
      serialOf(handover.carrier),
      serialOf(handover.mate),
      key(handover.at),
      serialOf(handover.c.available),
      serialOf(handover.c.w),
    ].join("|"),
    () => launchWorthOf(handover)
  );

function launchWorthOf({ c, carrier, mate, at }: Handover): Launch {
  const moved = projectBoard(c.board, [{ player: carrier, at }]);
  const after = holding(moved, mate, mate.gridPosition);
  const available = availableWithout(c.available, carrier.id);
  const fresh = context({ board: after, w: c.w, available, skillPlans: true });
  const thrown = after.ours.find((p) => p.id === mate.id) ?? mate;
  let best: Launch = { value: 0, thrower: null };
  for (const thrower of throwerBeside(fresh, thrown, carrier)) {
    const plan = bestLaunch({
      c: fresh,
      thrower,
      mate: thrown,
      landing: landingFor(fresh, thrown),
    });
    const value = plan ? plan.value * gateChance(plan, after.ours) : 0;
    if (value > best.value) best = { value, thrower };
  }
  return best;
}

const dropCost = (c: Context, at: Square): number =>
  c.board.turnsLeft === 0
    ? finalBallLoss(c, at, c.w.ballLoss)
    : c.turnover + c.w.ownDown + c.w.ballLoss;

function launchHandoff(
  c: Context,
  carrier: Player,
  mate: Player
): Activation | null {
  if (!launchable(c, mate, carrier)) return null;
  const approach = approachTo(carrier, mate, c.routes(carrier));
  if (approach === undefined) return null;
  const at = approach?.to ?? carrier.gridPosition;
  const launch = launchWorth({ c, carrier, mate, at });
  if (launch.value <= 0) return null;
  const target = catchTarget(
    mate,
    c.board.theirs,
    c.board.gs.getState(),
    "handoff"
  );
  const rolls: RollTarget[] = [
    ...(approach?.rolls ?? []),
    { kind: "catch", target },
  ];
  const chance =
    animosityPasses(carrier, mate) *
    sequenceChance(
      [
        { player: carrier, rolls: approach?.rolls ?? [] },
        { player: mate, rolls: [{ kind: "catch", target }] },
      ],
      c.teamReroll,
      (player, skill) =>
        c.board.gs.getRerollArbiter().skillRerollAvailable(player, skill)
    );
  return {
    player: carrier,
    action: "handoff",
    intent: { kind: "handoff", to: mate, route: approach, launcher: launch.thrower },
    tier: tierFor(chance, c.w.safeMove, "handoff"),
    value: chance * launch.value - (1 - chance) * dropCost(c, at),
    rolls,
  };
}

export function launchHandoffs(c: Context, carrier: Player): Activation[] {
  if (
    !c.skillPlans ||
    carrierOf(c.board)?.id !== carrier.id ||
    !c.available.get(carrier.id)?.has("handoff")
  )
    return [];
  return c.board.ours.flatMap((mate) => launchHandoff(c, carrier, mate) ?? []);
}

function pickedUpContext(c: Context, player: Player, pickup: Route): Context {
  const after = holding(c.board, player, pickup.to);
  const fresh = context({
    board: after,
    w: c.w,
    available: c.available,
    skillPlans: true,
  });
  const moved = after.ours.find((p) => p.id === player.id) ?? player;
  const plain = routesFor({ board: after, player: moved, extraUsed: pickup.squares });
  const own = fresh.teamReroll
    ? withTeamReroll(plain, moved, (skill) =>
        after.gs.getRerollArbiter().skillRerollAvailable(moved, skill)
      )
    : plain;
  return { ...fresh, routes: (p) => (p.id === player.id ? own : fresh.routes(p)) };
}

const picksUp = (c: Context, player: Player): boolean =>
  c.skillPlans &&
  standing(player) &&
  canCarry(player) &&
  c.available.get(player.id)?.has("handoff") === true &&
  c.board.ours.some((mate) => launchable(c, mate, player));

function handsOnInReach(c: Context, player: Player, pickup: Route): boolean {
  const [normal, rushes] = movesLeft(c.board, player, pickup.squares);
  return c.board.ours.some(
    (mate) =>
      launchable(c, mate, player) &&
      distance(pickup.to, mate.gridPosition) <= normal + rushes + 1
  );
}

const bestHandoffs = memoOn<Activation | null>();

const bestHandoff = (c: Context, player: Player, pickup: Route) =>
  bestHandoffs(
    c.board,
    [serialOf(player), serialOf(c.available), serialOf(c.w)].join("|"),
    () => bestHandoffOf(c, player, pickup)
  );

function bestHandoffOf(c: Context, player: Player, pickup: Route) {
  const picked = pickedUpContext(c, player, pickup);
  const carrier = picked.board.ours.find((p) => p.id === player.id) ?? player;
  let best: Activation | null = null;
  for (const handoff of launchHandoffs(picked, carrier))
    if (handoff.value > (best?.value ?? -Infinity)) best = handoff;
  return best;
}

export function pickupLaunches(c: Context, player: Player): Activation[] {
  const ball = firstBall(c.board);
  if (ball.kind !== "loose" || !picksUp(c, player)) return [];
  const pickup = c.routes(player).get(key(ball.at));
  if (!pickup || !handsOnInReach(c, player, pickup)) return [];
  const best = bestHandoff(c, player, pickup);
  if (best?.intent.kind !== "handoff") return [];
  return [
    {
      player,
      action: "handoff",
      intent: { ...best.intent, route: pickup },
      tier: tierFor(pickup.chance, c.w.pickupMin, "pickup"),
      value: gamble(
        c,
        pickup,
        c.w.pickup + pickupPace(c, player) + best.value
      ),
      rolls: [...pickup.rolls, ...best.rolls],
    },
  ];
}
