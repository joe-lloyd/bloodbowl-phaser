import { type FieldPlayer as Player } from "./board";

import { PlayerStatus } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { isRightStuffEligible } from "../../game/rules/throwTeammate";
import {
  type Board,
  pitchHeight,
  type Square,
  pitchWidth,
  acrossGap,
  forwardOf,
  frameOf,
  stepFrom,
  canCarry,
  carrierOf,
  firstBall,
  distance,
  key,
  neighbours,
  onPitch,
  standing,
  toGoal,
} from "./board";
import { type Route } from "./routes";
import {
  PassController,
  type PassRange,
} from "../../game/controllers/PassController";
import { type Context, crowd, gamble, tierFor } from "./activationContext";
import { CORNERS } from "./ballActivations";
import { passRange } from "./passRange";
import { passTarget, throwConditions } from "../../game/rules/rollPreview";
import { d6, withReroll } from "./chance";
import type { Activation, Role } from "./activations";
import { moveFeedingCost } from "./feeding";
import { addedThreat, threatMates } from "./threat";
import { THROW_REACH, throwersFor } from "./teammateActivations";
import {
  exposureCost,
  injuryRiskValue,
  nextTurnReach,
  opponentCanScore,
} from "./latePlans";

export interface RoleSquare {
  role: Role;
  at: Square;
  value: number;

  only?: string;
}

type AddSquare = (square: RoleSquare) => void;

function launchSquares(c: Context, carrier: Player, add: AddSquare): void {
  const { board, w } = c;
  const at = carrier.gridPosition;
  if (
    board.turnsLeft !== 1 ||
    !isRightStuffEligible(carrier) ||
    toGoal(board, at) > THROW_REACH + nextTurnReach(carrier)
  )
    return;
  for (const thrower of throwersFor(board, carrier))
    for (const s of neighbours(at))
      add({ role: "throw", at: s, value: w.launch, only: thrower.id });
}

function flankRunner(c: Context, carrier: Player): Player | undefined {
  const at = carrier.gridPosition;
  const wide = (p: Player) => acrossGap(c.board, p.gridPosition, at) >= 3;
  return c.board.ours
    .filter((p) => p.id !== carrier.id && standing(p) && canCarry(p))
    .sort(
      (a, b) =>
        b.stats.MA - a.stats.MA ||
        Number(wide(b)) - Number(wide(a)) ||
        a.id.localeCompare(b.id)
    )[0];
}

interface FlankPaysArgs {
  board: Board;
  carrier: Player;
  runner: Player;
  s: Square;
}

function flankPays({ board, carrier, runner, s }: FlankPaysArgs): boolean {
  const at = carrier.gridPosition;
  const range = PassController.rangeValue(at, s);
  const reached =
    (carrier.stats.PA > 0 && range !== null && range <= 1) ||
    distance(at, s) <= carrier.stats.MA;
  return reached && toGoal(board, s) <= nextTurnReach(runner);
}

function flankSquares(c: Context, carrier: Player, add: AddSquare): void {
  const { board, w } = c;
  const at = carrier.gridPosition;
  const pressed = crowd(board, at);
  const runner = pressed > 0 ? flankRunner(c, carrier) : undefined;
  if (!runner) return;
  const onTop = withThreat(c, runner);
  for (const ahead of [0, 1, 2, 3])
    for (let y = 1; y < pitchHeight() - 1; y++) {
      if (Math.abs(y - at.y) < 3) continue;
      const s = forwardOf(board, at, { along: ahead, across: y - at.y });
      if (
        onPitch(s) &&
        flankPays({ board: board, carrier: carrier, runner: runner, s: s })
      )
        add({
          role: "flank",
          at: s,
          value: onTop(w.flank * (pressed - crowd(board, s)), s),
          only: runner.id,
        });
    }
}

function deepReceiver(c: Context, carrier: Player): Player | undefined {
  const at = carrier.gridPosition;
  const hands = (p: Player) =>
    p.stats.AG - (hasSkill(p.skills, SkillType.CATCH) ? 1 : 0);
  const deepBy = (p: Player, lowest: number) =>
    isDeep({ c: c, from: at, s: p.gridPosition, receiver: p }) ??
    [...c.plainRoutes(p).values()].some(
      (r) =>
        r.chance >= lowest && isDeep({ c: c, from: at, s: r.to, receiver: p })
    );
  const risky = (p: Player) => Number(!deepBy(p, c.w.safeMove));
  return c.board.ours
    .filter(
      (p) =>
        p.id !== carrier.id &&
        standing(p) &&
        canCarry(p) &&
        !!c.available.get(p.id)?.has("move") &&
        deepBy(p, c.w.rushThreat > 0 ? 0 : c.w.safeMove)
    )
    .sort(
      (a, b) =>
        risky(a) - risky(b) ||
        hands(a) - hands(b) ||
        b.stats.MA - a.stats.MA ||
        a.id.localeCompare(b.id)
    )[0];
}

function deepSquares(c: Context, carrier: Player, add: AddSquare): void {
  const { board } = c;
  const at = carrier.gridPosition;
  if (carrier.stats.PA <= 0 || toGoal(board, at) <= nextTurnReach(carrier))
    return;

  const wentDeep = (p: Player) =>
    p.id !== carrier.id &&
    standing(p) &&
    !c.available.get(p.id)?.has("move") &&
    isDeep({ c: c, from: at, s: p.gridPosition, receiver: p });
  if (board.ours.some((element) => wentDeep(element))) return;
  const receiver = deepReceiver(c, carrier);
  if (!receiver) return;
  const worth = deepWorth(c, carrier, receiver);
  for (let x = 0; x < pitchWidth(); x++)
    for (let y = 1; y < pitchHeight() - 1; y++) {
      const s = { x, y };
      const range = isDeep({ c, from: at, s, receiver });
      if (range)
        add({ role: "deep", at: s, value: worth(s, range), only: receiver.id });
    }
}

function deepWorth(c: Context, carrier: Player, receiver: Player) {
  const { board, w } = c;
  const onTop = withThreat(c, receiver);
  const bonus = threatBonus(c, receiver);
  return (s: Square, range: PassRange): number => {
    if (toGoal(board, s) > receiver.stats.MA) return bonus(s);
    const state = board.gs.getState();
    const conditions = throwConditions(state, carrier, range.type);
    const target = passTarget(carrier, [], conditions, range);
    const throws = hasSkill(carrier.skills, SkillType.PASS)
      ? withReroll(d6(target))
      : d6(target);
    return onTop(w.deep * throws - w.deepCrowd * crowd(board, s), s);
  };
}

function threatBonus(c: Context, mate: Player): (at: Square) => number {
  const added = addedThreat(c, mate);
  return (at) => (added ? c.w.threat * added(at) : 0);
}

function withThreat(c: Context, mate: Player) {
  const bonus = threatBonus(c, mate);
  return (base: number, at: Square) => (base > 0 ? base + bonus(at) : base);
}

const receiverAhead = (board: Board, at: Square): Square[] =>
  [2, 3, 4].flatMap((along) =>
    [-2, 0, 2].map((across) => forwardOf(board, at, { along, across }))
  );

function receiverSquares(c: Context, carrier: Player, add: AddSquare): void {
  const { w } = c;
  const ahead = receiverAhead(c.board, carrier.gridPosition);
  for (const at of ahead) add({ role: "receiver", at, value: w.receiver });
  const open = ahead.filter((s) => onPitch(s));
  for (const mate of threatMates(c, carrier)) {
    const here = mate.gridPosition;
    const bonus = threatBonus(c, mate);
    const onTop = withThreat(c, mate);
    add({ role: "receiver", at: here, value: bonus(here), only: mate.id });
    for (const at of open)
      add({ role: "receiver", at, value: onTop(w.receiver, at), only: mate.id });
  }
}

interface IsDeepArgs {
  c: Context;
  from: Square;
  s: Square;
  receiver: Player;
}

function isDeep({ c, from, s, receiver }: IsDeepArgs) {
  const run = toGoal(c.board, s);
  const range = passRange(from, s);
  return s.y > 0 &&
    s.y < pitchHeight() - 1 &&
    run > 0 &&
    run <= nextTurnReach(receiver) &&
    !!range &&
    range.type !== "Long Bomb"
    ? range
    : null;
}

const TRANSFER_ROLES: ReadonlySet<Role> = new Set(["throw", "flank", "deep"]);

function transferSquares(c: Context, carrier: Player): RoleSquare[] {
  const out: RoleSquare[] = [];
  const add: AddSquare = (square) => {
    out.push(square);
  };
  launchSquares(c, carrier, add);
  flankSquares(c, carrier, add);
  deepSquares(c, carrier, add);
  return out;
}

function cornerWorth(
  c: Context,
  carrier: Player,
  transfer: RoleSquare[]
): number {
  const { board, w } = c;
  const acted = board.gs.getState().turn.activatedPlayerIds;
  const planned = transfer.some(
    (s) =>
      TRANSFER_ROLES.has(s.role) &&
      s.value > 0 &&
      onPitch(s.at) &&
      (s.only === undefined || !acted.has(s.only)) &&
      firmTransfer(c, s)
  );
  return w.cageCorner + (acted.has(carrier.id) && !planned ? w.cageKeep : 0);
}

function firmTransfer(c: Context, s: RoleSquare): boolean {
  if (s.role !== "deep") return true;
  const receiver = c.board.ours.find((p) => p.id === s.only);
  if (!receiver || toGoal(c.board, s.at) > receiver.stats.MA) return false;
  const route = c.plainRoutes(receiver).get(key(s.at));
  return (
    key(receiver.gridPosition) === key(s.at) ||
    (route?.chance ?? 0) >= c.w.safeMove
  );
}

function ownCarrierSquares(c: Context, carrier: Player, add: AddSquare): void {
  const { board } = c;
  const at = carrier.gridPosition;
  const transfer = board.turnsLeft === 0 ? [] : transferSquares(c, carrier);
  const corner = cornerWorth(c, carrier, transfer);
  for (const [dx, dy] of CORNERS)
    add({ role: "cage", at: { x: at.x + dx, y: at.y + dy }, value: corner });

  if (board.turnsLeft === 0) return;
  receiverSquares(c, carrier, add);
  for (const s of transfer) add(s);
}

interface CageWallSquaresArgs {
  board: Board;
  at: Square;
  press: number;
  add: AddSquare;
}

function cageWallSquares({ board, at, press, add }: CageWallSquaresArgs): void {
  for (const wall of board.theirs) {
    if (!standing(wall) || distance(wall.gridPosition, at) !== 1) continue;
    for (const s of neighbours(wall.gridPosition))
      if (distance(s, at) > 1) add({ role: "mark", at: s, value: press / 2 });
  }
}

function theirCarrierSquares(c: Context, carrier: Player, add: AddSquare): void {
  const { board, w } = c;
  const at = carrier.gridPosition;
  const heading = frameOf(board, carrier.teamId);
  const preserve =
    c.goal === "protect" &&
    board.persistentInjuries &&
    !opponentCanScore(board);

  const markers = board.ours.filter(
    (p) => standing(p) && distance(p.gridPosition, at) === 1
  ).length;
  const press = preserve ? 0 : w.markCarrier / (1 + markers);

  if (press > 0) {
    for (const s of neighbours(at))
      add({
        role: "mark",
        at: s,
        value: press + (board.marks.getUint8(key(s)) === 1 ? w.assist : 0),
      });
    cageWallSquares({ board: board, at: at, press: press, add: add });
  }

  for (const depth of [2, 4])
    for (const dy of [-4, -2, 0, 2, 4])
      add({
        role: "screen",
        at: stepFrom(heading, at, { along: depth, across: dy }),
        value: w.screen - depth * 0.5,
      });
}

const squaresOf = new WeakMap<Context, readonly RoleSquare[]>();

export function roleSquares(c: Context): readonly RoleSquare[] {
  const known = squaresOf.get(c);
  if (known) return known;
  const made = readRoleSquares(c);
  squaresOf.set(c, made);
  return made;
}

function readRoleSquares(c: Context): RoleSquare[] {
  const { board, w } = c;
  const out: RoleSquare[] = [];
  const add: AddSquare = ({ role, at, value, only }) => {
    if (onPitch(at) && value > 0)
      out.push(only ? { role, at, value, only } : { role, at, value });
  };
  const ball = firstBall(board);
  if (ball.kind === "carried" && ball.carrier.teamId === board.us) {
    ownCarrierSquares(c, ball.carrier, add);
  } else if (ball.kind === "carried") {
    theirCarrierSquares(c, ball.carrier, add);
  } else if (ball.kind === "loose") {
    for (const s of neighbours(ball.at))
      add({ role: "chase", at: s, value: w.chase });
  }
  return out;
}

interface Reposition {
  route: Route;
  gain: number;
  role: Role;
}

interface RoleRouteArgs {
  c: Context;
  player: Player;
  squares: readonly RoleSquare[];
  routes: Map<number, Route>;
}

function roleRoute({
  c,
  player,
  squares,
  routes,
}: RoleRouteArgs): Reposition | null {
  const { w } = c;
  const priorities = rolePriorities(player, squares);
  const { top } = priorities;
  const worth = worthFrom(c, player, priorities);
  const here =
    player.status === PlayerStatus.PRONE
      ? -w.standUp
      : worth(player.gridPosition);
  const rises = threatRises(c, player);
  let best: Reposition | null = null;
  for (const s of top.values()) {
    const route = routes.get(key(s.at));
    const lift = route ? routeLift(c, route, { s, rises }) : 0;
    if (!route || lift === 0) continue;
    const gain =
      gamble(c, route.chance, lift * (worth(s.at) - here)) -
      moveFeedingCost(c, player, s.at);
    if (gain > (best?.gain ?? 0.5)) best = { route, gain, role: s.role };
  }
  return best;
}

const THREAT_ROLES: ReadonlySet<Role> = new Set(["receiver", "deep"]);

function threatRises(c: Context, player: Player): (at: Square) => boolean {
  let bonus: ((at: Square) => number) | null = null;
  return (at) => {
    bonus ??= threatBonus(c, player);
    return bonus(at) > bonus(player.gridPosition);
  };
}

interface LiftArgs {
  s: RoleSquare;
  rises: (at: Square) => boolean;
}

function routeLift(c: Context, route: Route, { s, rises }: LiftArgs): number {
  if (route.chance >= c.w.safeMove) return 1;
  return THREAT_ROLES.has(s.role) && rises(s.at) ? c.w.rushThreat : 0;
}

type Priorities = ReturnType<typeof rolePriorities>;

const roleAt =
  (top: Priorities["top"]) =>
  (at: Square): number =>
    Math.max(0, top.get(key(at))?.value ?? 0);

function worthFrom(
  c: Context,
  player: Player,
  { top, marking }: Priorities
): (at: Square) => number {
  const { board, w } = c;
  const role = roleAt(top);
  return (at) => {
    const marked = marking.has(key(at)) ? 0 : board.marks.getUint8(key(at));
    return role(at) - marked * w.endInContact - exposureCost(c, player, at);
  };
}

export const roleValues = (player: Player, squares: readonly RoleSquare[]) =>
  roleAt(rolePriorities(player, squares).top);

export const squareWorth = (
  c: Context,
  player: Player,
  squares: readonly RoleSquare[]
) =>
  worthFrom(c, player, rolePriorities(player, squares));

function chaseRoute(
  c: Context,
  player: Player,
  routes: Map<number, Route>
): Reposition | null {
  const { board, w } = c;
  const target = chaseTarget(c, player);
  if (!target) return null;
  const now = distance(player.gridPosition, target);
  let best: Reposition | null = null;
  for (const route of routes.values()) {
    if (route.chance < w.safeMove || board.marks.getUint8(key(route.to)) > 0)
      continue;
    const gain =
      gamble(c, route.chance, (now - distance(route.to, target)) * 0.5) -
      moveFeedingCost(c, player, route.to);
    if (now > 3 && gain > (best?.gain ?? 0.5))
      best = { route, gain, role: "chase" };
  }
  return best;
}

function standUpActivation(c: Context, player: Player): Activation[] {
  return player.status === PlayerStatus.PRONE &&
    c.available.get(player.id)?.has("move")
    ? [
        {
          player,
          action: "move",
          intent: { kind: "stand-up" },
          tier: "support",
          value: c.w.standUp,
          rolls: [],
        },
      ]
    : [];
}

export function repositionActivation(
  c: Context,
  player: Player,
  squares: readonly RoleSquare[]
): Activation[] {
  const { board, w } = c;
  const routes = c.plainRoutes(player);
  const isCarrier = carrierOf(board)?.id === player.id;
  if (isCarrier) return [];
  const roles = canCarry(player)
    ? squares
    : squares.filter((s) => s.role !== "receiver");
  const best =
    roleRoute({ c: c, player: player, squares: roles, routes: routes }) ??
    chaseRoute(c, player, routes);
  const withdrawal = withdrawalRoute(c, player, routes);
  const selected =
    withdrawal && withdrawal.gain > (best?.gain ?? 0) ? withdrawal : best;
  if (!selected) return standUpActivation(c, player);
  return [
    {
      player,
      action: "move",
      intent: {
        kind: "reposition",
        role: selected.role,
        route: selected.route,
      },
      tier: tierFor(selected.route.chance, w.safeMove, "support"),
      value: selected.gain,
      rolls: selected.route.rolls,
    },
  ];
}

function withdrawalRoute(
  c: Context,
  player: Player,
  routes: Map<number, Route>
): Reposition | null {
  if (c.goal !== "protect") return null;
  const here = exposureCost(c, player, player.gridPosition);
  if (here === 0) return null;
  let best: Reposition | null = null;
  for (const route of routes.values()) {
    if (route.chance < c.w.safeMove) continue;
    const gain =
      route.chance * (here - exposureCost(c, player, route.to)) -
      (1 - route.chance) * (c.turnover + injuryRiskValue(c, player)) -
      moveFeedingCost(c, player, route.to);
    if (gain > (best?.gain ?? 0)) best = { route, gain, role: "safety" };
  }
  return best;
}

function rolePriorities(player: Player, squares: readonly RoleSquare[]) {
  const top = new Map<number, RoleSquare>();
  const marking = new Set<number>();
  for (const s of squares) {
    if (s.only && s.only !== player.id) continue;
    const best = top.get(key(s.at));
    if (!best || s.value > best.value) top.set(key(s.at), s);
    if (s.role === "mark") marking.add(key(s.at));
  }
  return { top, marking };
}

function chaseTarget(c: Context, player: Player): Square | null {
  const ball = firstBall(c.board);
  if (ball.kind === "none" || !standing(player)) return null;
  if (
    c.board.turnsLeft === 0 &&
    ball.kind === "carried" &&
    ball.carrier.teamId === c.board.us
  )
    return null;
  return ball.at;
}
