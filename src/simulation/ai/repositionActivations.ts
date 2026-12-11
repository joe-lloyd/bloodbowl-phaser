import { type FieldPlayer as Player } from "./board";

import { PlayerStatus } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import {
  isRightStuffEligible,
  teamMateModes,
} from "../../game/rules/throwTeammate";
import {
  CORNERS,
  type Board,
  pitchHeight,
  type Square,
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
import { PassController } from "../../game/controllers/PassController";
import {
  type Context,
  crowd,
  gamble,
  movingMates,
  tierFor,
  variantRoot,
} from "./activationContext";
import { memoOn } from "./boardMemo";
import {
  type DeepRead,
  deepCeiling,
  deepReachable,
  deepValues,
  ourDeep,
} from "./deepThreat";
import type { Activation, Role } from "./activations";
import { moveFeedingCost } from "./feeding";
import { hungry } from "./feedingSupport";
import { throwReach, throwable, throwersFor } from "./teammateActivations";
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
    toGoal(board, at) > throwReach(carrier) + nextTurnReach(carrier)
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
          value: w.flank * (pressed - crowd(board, s)),
          only: runner.id,
        });
    }
}

const DEEP_PRUNE = 0.5;

function deepSpots(c: Context, read: DeepRead, receiver: Player): Square[] {
  const spots = [
    receiver.gridPosition,
    ...[...c.moveRoutes(receiver).values()].map((route) => route.to),
  ];
  return spots.filter((s) => deepReachable(read, receiver, s));
}

function deepRoles(c: Context, read: DeepRead, worth: number): RoleSquare[] {
  const out: RoleSquare[] = [];
  for (const receiver of read.helpers) {
    if (worth * deepCeiling(read, receiver) < DEEP_PRUNE) continue;
    const spots = deepSpots(c, read, receiver);
    const values = deepValues(read, receiver, spots);
    for (const [i, at] of spots.entries())
      out.push({
        role: "deep",
        at,
        value: worth * (values[i] ?? 0),
        only: receiver.id,
      });
  }
  return out;
}

const deepRolesByRead = new WeakMap<DeepRead, Map<number, RoleSquare[]>>();

function deepSquares(c: Context, add: AddSquare): void {
  const { board, w } = c;
  const worth = w.touchdown * w.deepThreat;
  if (worth <= 0) return;
  const carrier = carrierOf(board);
  if (!carrier) return;
  const helpers = movingMates(c, carrier);
  const read = ourDeep({ board, mark: w.deepMark, helpers });
  if (!read) return;
  let byWorth = deepRolesByRead.get(read);
  if (!byWorth)
    deepRolesByRead.set(read, (byWorth = new Map<number, RoleSquare[]>()));
  let roles = byWorth.get(worth);
  if (!roles) byWorth.set(worth, (roles = deepRoles(c, read, worth)));
  for (const role of roles) add(role);
}

function transferSquares(c: Context, carrier: Player): RoleSquare[] {
  const out: RoleSquare[] = [];
  const add: AddSquare = (square) => {
    out.push(square);
  };
  launchSquares(c, carrier, add);
  flankSquares(c, carrier, add);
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
      s.value > 0 &&
      onPitch(s.at) &&
      (s.only === undefined || !acted.has(s.only))
  );
  return w.cageCorner + (acted.has(carrier.id) && !planned ? w.cageKeep : 0);
}

function ownCarrierSquares(c: Context, carrier: Player, add: AddSquare): void {
  const { board, w } = c;
  const at = carrier.gridPosition;
  const transfer = board.turnsLeft === 0 ? [] : transferSquares(c, carrier);
  const corner = cornerWorth(c, carrier, transfer);
  for (const [dx, dy] of CORNERS)
    add({ role: "cage", at: { x: at.x + dx, y: at.y + dy }, value: corner });

  if (board.turnsLeft === 0) return;
  for (const ahead of [2, 3, 4])
    for (const dy of [-2, 0, 2])
      add({
        role: "receiver",
        at: forwardOf(board, at, { along: ahead, across: dy }),
        value: w.receiver,
      });
  for (const s of transfer) add(s);
  deepSquares(c, add);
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

function theirCarrierSquares(
  c: Context,
  carrier: Player,
  add: AddSquare
): void {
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

const roleSquaresByContext = new WeakMap<Context, readonly RoleSquare[]>();
const roleSquaresByTurnover = memoOn<readonly RoleSquare[]>();

export function roleSquares(c: Context): readonly RoleSquare[] {
  const root = variantRoot(c);
  if (root)
    return roleSquaresByTurnover(root, String(c.turnover), () => squaresFor(c));
  let found = roleSquaresByContext.get(c);
  if (!found) roleSquaresByContext.set(c, (found = squaresFor(c)));
  return found;
}

function squaresFor(c: Context): RoleSquare[] {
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
  parkSquares(c, add);
  return out;
}

const parkKind = (mate: Player): number => {
  if (hasSkill(mate.skills, SkillType.SWOOP)) return 1;
  return hasSkill(mate.skills, SkillType.LETHAL_FLIGHT) ? 0.6 : 0.3;
};

const steadies = (thrower: Player, mate: Player): number =>
  hasSkill(thrower.skills, SkillType.REALLY_STUPID) &&
  !hasSkill(mate.skills, SkillType.REALLY_STUPID)
    ? 0.5
    : 0;

function parkedMate(board: Board, thrower: Player): Player | undefined {
  const carrier = carrierOf(board);
  const gap = (m: Player) => distance(m.gridPosition, thrower.gridPosition);
  return board.ours
    .filter((m) => m.id !== carrier?.id && throwable(thrower, m))
    .sort(
      (a, b) =>
        parkKind(b) - parkKind(a) || gap(a) - gap(b) || a.id.localeCompare(b.id)
    )[0];
}

const parksBeside = (c: Context, thrower: Player): boolean =>
  !c.available.has(thrower.id) ||
  hasSkill(thrower.skills, SkillType.REALLY_STUPID);

function parkingSquares(thrower: Player): Square[] {
  if (hasSkill(thrower.skills, SkillType.REALLY_STUPID))
    return neighbours(thrower.gridPosition);
  const out: Square[] = [];
  const { x, y } = thrower.gridPosition;
  const reach = thrower.stats.MA;
  for (let dx = -reach; dx <= reach; dx++)
    for (let dy = -reach; dy <= reach; dy++)
      if (dx !== 0 || dy !== 0) out.push({ x: x + dx, y: y + dy });
  return out;
}

function stayBeside(c: Context, thrower: Player, add: AddSquare): void {
  if (!hasSkill(thrower.skills, SkillType.REALLY_STUPID)) return;
  for (const mate of c.board.ours) {
    if (c.available.has(mate.id) || !throwable(thrower, mate)) continue;
    const value = c.w.park * (parkKind(mate) + steadies(thrower, mate));
    for (const at of neighbours(mate.gridPosition))
      add({ role: "park", at, value, only: thrower.id });
  }
}

function parkSquares(c: Context, add: AddSquare): void {
  const { board, w } = c;
  if (board.turnsLeft === 0) return;
  for (const thrower of board.ours) {
    if (!standing(thrower) || teamMateModes(thrower).length === 0) continue;
    stayBeside(c, thrower, add);
    if (!parksBeside(c, thrower)) continue;
    const mate = parkedMate(board, thrower);
    if (!mate) continue;
    const value = w.park * (parkKind(mate) + steadies(thrower, mate));
    for (const at of parkingSquares(thrower))
      add({ role: "park", at, value, only: mate.id });
  }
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
  let best: Reposition | null = null;
  for (const s of top.values()) {
    const route = routes.get(key(s.at));
    if (!route) continue;
    const gain =
      gamble(c, route.chance, worth(s.at) - here) -
      moveFeedingCost(c, player, s.at);
    if (gain > (best?.gain ?? 0.5)) best = { route, gain, role: s.role };
  }
  return best;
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

export const roleWinners = (player: Player, squares: readonly RoleSquare[]) =>
  rolePriorities(player, squares).top;

export const squareWorth = (
  c: Context,
  player: Player,
  squares: readonly RoleSquare[]
) => worthFrom(c, player, rolePriorities(player, squares));

const parkedHere = (player: Player, squares: readonly RoleSquare[]) =>
  roleValues(
    player,
    squares.filter((s) => s.role === "park")
  )(player.gridPosition);

interface ChaseArgs {
  c: Context;
  player: Player;
  routes: Map<number, Route>;
  held: number;
}

function chaseRoute({ c, player, routes, held }: ChaseArgs): Reposition | null {
  const { board } = c;
  const target = chaseTarget(c, player);
  if (!target) return null;
  const now = distance(player.gridPosition, target);
  let best: Reposition | null = null;
  for (const route of routes.values()) {
    if (board.marks.getUint8(key(route.to)) > 0) continue;
    const gain =
      gamble(c, route.chance, (now - distance(route.to, target)) * 0.5) -
      moveFeedingCost(c, player, route.to);
    if (now > 3 && gain > (best?.gain ?? 0.5 + held))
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

const repositions = (c: Context, player: Player) =>
  carrierOf(c.board)?.id !== player.id && !hungry(c, player);

export function repositionActivation(
  c: Context,
  player: Player,
  squares: readonly RoleSquare[]
): Activation[] {
  const { w } = c;
  const routes = c.moveRoutes(player);
  if (!repositions(c, player)) return [];
  const roles = canCarry(player)
    ? squares
    : squares.filter((s) => s.role !== "receiver");
  const best =
    roleRoute({ c: c, player: player, squares: roles, routes: routes }) ??
    chaseRoute({ c, player, routes, held: parkedHere(player, roles) });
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
