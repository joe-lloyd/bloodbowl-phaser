import { type FieldPlayer as Player } from "./board";

import { withPinMoves } from "./chompPin";
import { type ActionType } from "../../types/events";
import { type BlockReplacement } from "../../types/BlockReplacement";
import type {
  SwoopFacing,
  TeamMateMode,
} from "../../game/rules/throwTeammate";
import { byCodeUnit } from "../../game/core/order";
import {
  type Board,
  type Square,
  ballFocuses,
  carriedBy,
  carrierOf,
  distance,
  firstBall,
  focusBall,
} from "./board";
import { hasTackleZone } from "../../types/Player";
import { type RollTarget, sequenceChance } from "./chance";
import { type Route } from "./routes";
import { type Weights } from "./weights";
import {
  type Context,
  context,
  forActivation,
} from "./activationContext";
import {
  carrierActivations,
  deepReceiverActivations,
  handoffActivations,
} from "./ballActivations";
import { lastTurnReceivers, passPlans } from "./lastTurns";
import {
  assistActivations,
  blitzActivations,
  carrierBlitzActivations,
  type MarkerHit,
  blockActivations,
  hitKeepsTurnChance,
} from "./blockActivations";
import { unfedChance } from "./feeding";
import { repositionActivation, roleSquares } from "./repositionActivations";
import { SKILL_PLANS } from "./skillActivations";
import { foulActivations } from "./foulActivations";
import { gateOnly, gatePriced } from "./gateActivations";
import {
  type Turn,
  chargeMoves,
  leftAfterPickup,
  pickupSquare,
  rankTurn,
  turnLeft,
  turnOf,
} from "./turnValue";
import { puntActivations } from "./puntActivations";
import { throwFeeds } from "./throwFeeds";
import { launchHandoffs, pickupLaunches } from "./launchChain";
import { fumblerooskiActivations } from "./fumblerooskiActivations";
import { pickupActivation } from "./pickupActivations";
import {
  pendingReplacement,
  replacementBlitzes,
} from "./replacementActivations";
import {
  feedActivations,
  feedingSupportActivations,
  hitFeedingSupport,
  holdsFeedingSupport,
} from "./feedingSupport";

const TIERS = [
  "prepare",
  "score",
  "handoff",
  "carrier",
  "sure-block",
  "pickup",
  "assist",
  "blitz",
  "support",
  "risky",
] as const;
export type Tier = (typeof TIERS)[number];

export type Role =
  | "cage"
  | "receiver"
  | "mark"
  | "screen"
  | "chase"
  | "stall"
  | "safety"
  | "feed"
  | "throw"
  | "park"
  | "flank"
  | "deep"
  | "steady";

export type Intent =
  | { kind: "score"; route: Route }
  | { kind: "carrier"; route: Route }
  | { kind: "pickup"; route: Route }
  | { kind: "secure-ball"; route: Route }
  | { kind: "gaze"; target: Player; route: Route | null }
  | { kind: "multiple-block"; targets: [Player, Player] }
  | { kind: "handoff"; to: Player; route: Route | null; launcher: Player | null }
  | {
      kind: "pass";
      to: Player;
      route: Route | null;
      setPiece: boolean;
      hailMary: boolean;
    }
  | {
      kind: "throw-teammate";
      mate: Player;
      aim: Square;
      carrying: boolean;
      mode: TeamMateMode;
      swoop?: SwoopFacing;
      route: Route | null;
    }
  | { kind: "block"; target: Player }
  | { kind: "foul"; target: Player; route: Route | null }
  | { kind: "blitz"; target: Player; route: Route | null }
  | {
      kind: "replacement";
      replacement: BlockReplacement;
      target: Player;
      route: Route | null;
    }
  | { kind: "reposition"; role: Role; route: Route; partner?: Player }
  | { kind: "punt"; aim: Square; route: Route | null }
  | { kind: "ball-and-chain"; aim: Square }
  | { kind: "fumblerooski"; aim: Square; receiver: Player }
  | { kind: "bomb"; aim: Square }
  | { kind: "stand-up" };

export interface Activation {
  player: Player;

  action: ActionType;
  intent: Intent;
  tier: Tier;
  value: number;
  own?: number;

  rolls: RollTarget[];
}

export type Available = ReadonlyMap<string, ReadonlySet<ActionType>>;

const plainRoute = ({ to, path, squares, rolls, chance }: Route): Route => ({
  to,
  path,
  squares,
  rolls,
  chance,
});

export function plainActivation(plan: Activation): Activation {
  const { intent } = plan;
  if (!("route" in intent) || !intent.route) return plan;
  return { ...plan, intent: { ...intent, route: plainRoute(intent.route) } };
}

function launchIdentity(intent: {
  mode: TeamMateMode;
  mate: Player;
  aim: Square;
  swoop?: SwoopFacing;
}): string {
  const swoop = intent.swoop ? `/${intent.swoop}` : "";
  return `${intent.mode}/${intent.mate.id}/${String(intent.aim.x)},${String(intent.aim.y)}${swoop}`;
}

export function planIdentity(plan: Activation): string {
  const prefix = `${plan.player.id}/${plan.action}/${plan.intent.kind}`;
  const intent = plan.intent;
  if ("to" in intent) return `${prefix}/${intent.to.id}`;
  if ("target" in intent) return `${prefix}/${intent.target.id}`;
  if ("mate" in intent) return `${prefix}/${launchIdentity(intent)}`;
  if ("aim" in intent)
    return `${prefix}/${String(intent.aim.x)},${String(intent.aim.y)}`;
  if ("targets" in intent)
    return `${prefix}/${intent.targets
      .map((player) => player.id)
      .sort(byCodeUnit)
      .join(",")}`;
  if ("route" in intent)
    return `${prefix}/${String(intent.route.to.x)},${String(intent.route.to.y)}`;
  return prefix;
}

const byTier = (a: Activation, b: Activation) =>
  TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) ||
  a.player.id.localeCompare(b.player.id);

function sortActivations(list: Activation[]): Activation[] {
  return [...list].sort((a, b) => b.value - a.value || byTier(a, b));
}

function carrierOptions(
  c: Context,
  player: Player,
  actions: ReadonlySet<ActionType>
): Activation[] {
  const out: Activation[] = [];
  if (actions.has("move"))
    out.push(
      ...carrierActivations(c, player),
      ...fumblerooskiActivations(c, player, ownPlan(c))
    );
  if (actions.has("handoff"))
    out.push(...handoffActivations(c, player), ...launchHandoffs(c, player));
  if (actions.has("pass")) out.push(...passPlans(c, player));
  if (actions.has("punt")) out.push(...puntActivations(c, player));
  if (actions.has("blitz")) out.push(...carrierBlitzActivations(c, player));
  return out;
}

interface Actor {
  player: Player;
  actions: ReadonlySet<ActionType>;
}

function fieldOptions(c: Context, actor: Actor, pickup: Context): Activation[] {
  const { player, actions } = actor;
  const out: Activation[] = [
    ...pickupOptions(pickup, player, actions),
    ...pickupLaunches(pickup, player),
  ];
  if (actions.has("block")) out.push(...blockActivations(c, player));
  out.push(...skillOptions(c, actor, pickup));
  if (actions.has("blitz"))
    out.push(...blitzActivations(c, player), ...replacementBlitzes(c, player));
  if (actions.has("foul")) out.push(...foulActivations(c, player));
  if (actions.has("move"))
    out.push(...repositionActivation(c, player, roleSquares(c)));
  return out;
}

const ownPlan = (c: Context) => (mate: Player) =>
  Math.max(
    0,
    ...forPlayer(forActivation(c, mate, 0), {
      player: mate,
      actions: c.available.get(mate.id) ?? new Set<ActionType>(),
    }).map((plan) => plan.value)
  );

function forPlayer(c: Context, actor: Actor, pickup = c): Activation[] {
  const { player, actions } = actor;
  const out =
    carrierOf(c.board)?.id === player.id
      ? carrierOptions(c, player, actions)
      : fieldOptions(c, actor, pickup);
  return out.filter((a) => actions.has(a.action) && a.value > 0);
}

interface ActivationsArgs {
  board: Board;
  w: Weights;
  available: Available;
  skillPlans?: boolean;
}

function bestPerPlan(lists: readonly Activation[][]): Activation[] {
  const best = new Map<string, Activation>();
  for (const plan of lists.flat()) {
    const id = planIdentity(plan);
    const seen = best.get(id);
    if (!seen || plan.value > seen.value) best.set(id, plan);
  }
  return sortActivations([...best.values()]);
}

function holdsOtherBall(board: Board, player: Player): boolean {
  const held = carriedBy(board, player);
  return held !== undefined && held.id !== board.balls[0].id;
}

export function activations(args: ActivationsArgs): Activation[] {
  if (args.board.balls.length === 1) return activationsOn(args);
  return bestPerPlan(
    ballFocuses(args.board).map((board) =>
      activationsOn({ ...args, board }).filter(
        (plan) => !holdsOtherBall(board, plan.player)
      )
    )
  );
}

function activationsOn({
  board,
  w,
  available,
  skillPlans = true,
}: ActivationsArgs): Activation[] {
  const c = context({
    board: board,
    w: w,
    available: available,
    skillPlans: skillPlans,
  });
  const { turn, plans } = turnPlans(c);
  const carrier = carrierOf(board);
  const extras = [
    ...(carrier?.teamId === board.us ? deepReceiverActivations(c, carrier) : []),
    ...assistActivations(c, plans),
    ...hitFeedingSupport(c, plans, (player) => turnLeft(turn, player)),
    ...feedingSupportActivations(c),
    ...lastTurnReceivers(c),
    ...throwFeeds(c),
  ];
  const priced = withPinMoves(
    c,
    gatePriced(c, [...plans, ...chargeMoves(extras, turn)])
  );
  return rankTurn(
    hitMarkersFirst(
      c,
      priced.filter((plan) => plan.value > 0)
    ),
    turn,
    byTier
  );
}

function alonePlans(c: Context, actor: Player | null) {
  return c.board.ours
    .filter((player) => player.id !== actor?.id && c.available.has(player.id))
    .map((player) => {
      const actions = c.available.get(player.id) ?? new Set<ActionType>();
      const plans = forPlayer(forActivation(c, player, 0), { player, actions });
      return { player, actions, plans };
    });
}

const turnFrom = (c: Context, alone: ReturnType<typeof alonePlans>) =>
  turnOf(
    c,
    new Map(alone.map(({ player, plans }) => [player.id, gateOnly(c, plans)]))
  );

function turnPlans(c: Context): { turn: Turn; plans: Activation[] } {
  const alone = alonePlans(c, null);
  const turn = turnFrom(c, alone);
  const plans = alone.flatMap((actor) => {
    const { player, plans: last } = actor;
    const lost = turnLeft(turn, player);
    if (lost <= 0) return last;
    const active = forActivation(c, player, lost);
    const pickup = last.some((plan) => pickupSquare(plan) !== undefined)
      ? forActivation(c, player, leftAfterPickup(turn, player))
      : active;
    return forPlayer(active, actor, pickup);
  });
  return { turn, plans };
}

export function turnLeftFor(
  c: Context,
  actor: Player,
  retained?: Activation | null
): number {
  const turn = turnFrom(c, alonePlans(c, actor));
  const pickup = retained && pickupSquare(retained);
  const ball = firstBall(c.board);
  return pickup && ball.kind === "loose" && distance(pickup, ball.at) === 0
    ? leftAfterPickup(turn, actor)
    : turn.total;
}

function markerHit(
  plan: Activation,
  markers: readonly Player[]
): MarkerHit | null {
  if (plan.tier !== "sure-block" && plan.tier !== "blitz") return null;
  const intent = plan.intent;
  if (intent.kind !== "block" && intent.kind !== "blitz") return null;
  if (markers.every((m) => m.id !== intent.target.id)) return null;
  return {
    attacker: plan.player,
    target: intent.target,
    route: intent.kind === "blitz" ? intent.route : null,
    blitz: intent.kind === "blitz",
  };
}

function hitMarkersFirst(c: Context, plans: Activation[]): Activation[] {
  const carrier = carrierOf(c.board);
  if (carrier?.teamId !== c.board.us) return plans;
  const markers = c.board.theirs.filter(
    (p) =>
      hasTackleZone(p) && distance(p.gridPosition, carrier.gridPosition) === 1
  );
  const hits = plans
    .filter((plan) => plan.player.id !== carrier.id)
    .flatMap((plan) => markerHit(plan, markers) ?? []);
  if (hits.length === 0) return plans;
  const hitFirst = Math.max(...hits.map((hit) => hitKeepsTurnChance(c, hit)));
  const scoreChance = (route: Route, rolls: readonly RollTarget[]) =>
    sequenceChance([{ player: carrier, rolls }], c.teamReroll) *
    (1 - unfedChance({ c, player: carrier, action: "move", at: route.to }));
  return plans.filter(
    (plan) =>
      plan.player.id !== carrier.id ||
      plan.action !== "move" ||
      (plan.intent.kind === "score" &&
        scoreChance(plan.intent.route, plan.rolls) >= hitFirst)
  );
}

function movementContinuation(c: Context, player: Player): Activation[] {
  if (holdsFeedingSupport(c, player)) return [];
  if (carrierOf(c.board)?.id === player.id)
    return [
      ...carrierActivations(c, player),
      ...fumblerooskiActivations(c, player, ownPlan(c)),
    ];
  return [
    ...pickupActivation(c, player),
    ...repositionActivation(c, player, roleSquares(c)),
    ...[...feedingSupportActivations(c), ...lastTurnReceivers(c)].filter(
      (a) => a.player.id === player.id
    ),
    ...feedActivations(c, player),
  ];
}

function blitzContinuation(
  c: Context,
  player: Player,
  used: boolean
): Activation[] {
  const declared = pendingReplacement(c.board, player);
  if (declared) return replacementBlitzes(c, player, declared);
  const carrying = carrierOf(c.board)?.id === player.id;
  if (!used && carrying) return carrierBlitzActivations(c, player);
  if (!used)
    return [...blitzActivations(c, player), ...pickupActivation(c, player)];
  if (carrying) return carrierActivations(c, player);
  return [
    ...pickupActivation(c, player),
    ...repositionActivation(c, player, roleSquares(c)),
    ...feedActivations(c, player),
  ];
}

interface ContinuationOptionsArgs {
  c: Context;
  player: Player;
  action: ActionType;
  blitzBlockUsed: boolean;
}

function continuationOptions({
  c,
  player,
  action,
  blitzBlockUsed,
}: ContinuationOptionsArgs): Activation[] {
  const capability = c.skillPlans ? SKILL_PLANS[action] : undefined;
  if (capability) return capability(c, player);
  if (action === "blitz") return blitzContinuation(c, player, blitzBlockUsed);
  return CONTINUATIONS[action]?.(c, player) ?? [];
}

interface ContinuationPlansArgs {
  board: Board;
  w: Weights;
  player: Player;
  action: ActionType;
  blitzBlockUsed: boolean;
  available: Available;
  skillPlans?: boolean;
  turnLeft: number | null;
  retained?: Activation | null;
}

function continuationBoards(board: Board, player: Player): Board[] {
  if (board.balls.length === 1) return [board];
  const held = carriedBy(board, player);
  return held ? [focusBall(board, held.id)] : ballFocuses(board);
}

export function aimsAt(against: string | undefined, plan: Activation): boolean {
  if (against === undefined) return true;
  const { intent } = plan;
  return "target" in intent ? intent.target.teamId === against : true;
}

export function continuationPlans(args: ContinuationPlansArgs): Activation[] {
  const against = args.board.gs.getState().activePlayer?.against;
  const lists = continuationBoards(args.board, args.player).map((board) =>
    continuationOn({ ...args, board }).filter((plan) => aimsAt(against, plan))
  );
  return lists.length === 1 ? (lists[0] ?? []) : bestPerPlan(lists);
}

const continuationContext = ({
  board,
  w,
  player,
  action,
  available,
  skillPlans = true,
}: ContinuationPlansArgs): Context =>
  context({
    board: board,
    w: w,
    available: new Map([
      ...available,
      [player.id, new Set<ActionType>([action])],
    ]),
    skillPlans: skillPlans,
  });

export const actorTurnLeft = (args: ContinuationPlansArgs): number =>
  turnLeftFor(continuationContext(args), args.player, args.retained);

function continuationOn(args: ContinuationPlansArgs): Activation[] {
  const { player, action, blitzBlockUsed, turnLeft } = args;
  const turn = continuationContext(args);
  const options = continuationOptions({
    c: forActivation(
      turn,
      player,
      turnLeft ?? turnLeftFor(turn, player, args.retained)
    ),
    player: player,
    action: action,
    blitzBlockUsed: blitzBlockUsed,
  });
  return sortActivations(options.filter((a) => a.value > 0));
}

export function continuation(
  ...args: Parameters<typeof continuationPlans>
): Activation | null {
  return continuationPlans(...args)[0] ?? null;
}

function pickupOptions(
  c: Context,
  player: Player,
  actions: ReadonlySet<ActionType>
): Activation[] {
  const action = (["move", "blitz", "handoff"] as const).find((candidate) =>
    actions.has(candidate)
  );
  if (!action) return [];
  return pickupActivation(c, player).map((activation) => ({
    ...activation,
    action: action === "move" ? activation.action : action,
  }));
}

function skillOptions(c: Context, actor: Actor, pickup: Context): Activation[] {
  const { player, actions } = actor;
  if (!c.skillPlans) return [];
  return [...actions].flatMap(
    (action) =>
      SKILL_PLANS[action]?.(action === "secureBall" ? pickup : c, player) ?? []
  );
}

function transferContinuation(
  c: Context,
  player: Player,
  action: "handoff" | "pass"
): Activation[] {
  if (carrierOf(c.board)?.id !== player.id) return pickupActivation(c, player);
  return action === "handoff"
    ? [...handoffActivations(c, player), ...launchHandoffs(c, player)]
    : passPlans(c, player);
}

const CONTINUATIONS: Partial<
  Record<ActionType, (c: Context, player: Player) => Activation[]>
> = {
  move: movementContinuation,
  block: blockActivations,
  handoff: (c, player) => transferContinuation(c, player, "handoff"),
  pass: (c, player) => transferContinuation(c, player, "pass"),
  foul: foulActivations,
  punt: (c, player) =>
    carrierOf(c.board)?.id === player.id ? puntActivations(c, player) : [],
};
