import {
  type FieldPlayer as Player,
  type Board,
  type Square,
  distance,
  firstBall,
  standing,
} from "./board";
import { type ActionType } from "../../types/events";
import { fallRisk } from "./routes";
import type { Activation } from "./activations";
import type { Context } from "./activationContext";

interface Planned {
  action: ActionType;
  pickup: boolean;
  mates: readonly string[];
  partners: readonly string[];
  value: number;
}

export interface Turn {
  planned: ReadonlyMap<string, readonly Planned[]>;
  total: number;
  once: ReadonlySet<ActionType>;
  reactors: ReadonlySet<string>;
  ball: Square | null;
  keptBack: number;
}

const MOVES_BALL: ReadonlySet<Activation["intent"]["kind"]> = new Set([
  "pickup",
  "secure-ball",
  "carrier",
  "handoff",
  "pass",
  "punt",
  "throw-teammate",
  "fumblerooski",
]);

const NEAR_BALL = 2;

function changesBoard(turn: Turn, { intent }: Activation): boolean {
  if (MOVES_BALL.has(intent.kind)) return true;
  const { ball } = turn;
  if (!ball) return false;
  const near = (p: Player) => distance(p.gridPosition, ball) <= NEAR_BALL;
  if ("target" in intent) return near(intent.target);
  if (intent.kind === "bomb") return distance(intent.aim, ball) <= NEAR_BALL;
  return "targets" in intent && intent.targets.some((t) => near(t));
}

function optionValue(turn: Turn, plan: Activation): number {
  if (turn.keptBack === 0 || !changesBoard(turn, plan)) return 0;
  const mate = mateOf(plan);
  let kept = 0;
  for (const id of turn.reactors)
    if (id !== plan.player.id && id !== mate) kept++;
  return turn.keptBack * kept;
}

function reactorsOf(board: Board, planned: Turn["planned"]): Set<string> {
  const ball = firstBall(board);
  return new Set(
    board.ours
      .filter(
        (p) =>
          standing(p) &&
          top(planned.get(p.id) ?? [], every) > 0 &&
          (ball.kind === "none" ||
            distance(p.gridPosition, ball.at) <= p.stats.MA + 3)
      )
      .map((p) => p.id)
  );
}

function mateOf({ intent }: Activation): string | null {
  if ("to" in intent) return intent.to.id;
  if ("receiver" in intent) return intent.receiver.id;
  return "mate" in intent ? intent.mate.id : null;
}

function partnersOf({ intent }: Activation): string[] {
  if (intent.kind === "throw-teammate") return [intent.mate.id];
  if (intent.kind === "reposition" && intent.role === "throw" && intent.partner)
    return [intent.partner.id];
  return [];
}

export function pickupSquare({ intent }: Activation): Square | undefined {
  if (intent.kind === "pickup" || intent.kind === "secure-ball")
    return intent.route.to;
  if (
    intent.kind === "handoff" &&
    intent.route?.rolls.some((roll) => roll.kind === "pickup")
  )
    return intent.route.to;
  return undefined;
}

function matesOf(plan: Activation): string[] {
  const { intent } = plan;
  const launcher = intent.kind === "handoff" ? intent.launcher : null;
  const partner = intent.kind === "reposition" ? intent.partner : undefined;
  return [mateOf(plan), launcher?.id ?? null, partner?.id ?? null].filter(
    (id) => id !== null
  );
}

function onceActions(board: Board): ReadonlySet<ActionType> {
  const once = new Set<ActionType>();
  if (board.rivals.length === 1) once.add("blitz").add("foul");
  if (board.balls.length === 1) once.add("pass").add("handoff");
  return once;
}

const top = (planned: readonly Planned[], keep: (p: Planned) => boolean) =>
  Math.max(0, ...planned.filter((p) => keep(p)).map((p) => p.value));

const every = () => true;

export function turnOf(
  c: Context,
  plans: ReadonlyMap<string, readonly Activation[]>
): Turn {
  const { board } = c;
  const planned = new Map(
    [...plans].map(([id, list]) => [
      id,
      list.map((plan) => ({
        action: plan.action,
        pickup: pickupSquare(plan) !== undefined,
        mates: matesOf(plan),
        partners: partnersOf(plan),
        value: plan.value,
      })),
    ])
  );
  const once = onceActions(board);
  const ball = firstBall(board);
  return {
    planned,
    total: kept({ planned, once }, { without: new Set(), keeps: every }),
    once,
    reactors: reactorsOf(board, planned),
    ball: ball.kind === "none" ? null : ball.at,
    keptBack: c.w.keptBack,
  };
}

interface Keeping {
  without: ReadonlySet<string>;
  keeps: (p: Planned) => boolean;
}

type Bits = ReadonlyMap<string, number>;

function resourceBits(
  { planned, once }: Pick<Turn, "planned" | "once">,
  without: ReadonlySet<string>
): Bits {
  const partners = [...planned]
    .filter(([id]) => !without.has(id))
    .flatMap(([, list]) => list.flatMap((plan) => plan.partners))
    .filter((partner) => !without.has(partner));
  const names = new Set([...once, ...partners]);
  return new Map([...names].map((name, index) => [name, 1 << (index + 1)]));
}

const LOOSE_BALL = 1;

const spends = (id: string, plan: Planned, bits: Bits): number =>
  [id, plan.action, ...plan.partners].reduce(
    (used, name) => used | (bits.get(name) ?? 0),
    plan.pickup ? LOOSE_BALL : 0
  );

function optionsOf(id: string, list: readonly Planned[], bits: Bits) {
  const options = new Map([[0, 0]]);
  for (const plan of list) {
    const used = spends(id, plan, bits);
    options.set(used, Math.max(options.get(used) ?? 0, plan.value));
  }
  return options;
}

function withOptions(
  best: ReadonlyMap<number, number>,
  options: ReadonlyMap<number, number>
): Map<number, number> {
  const next = new Map<number, number>();
  for (const [used, value] of best)
    for (const [spent, gain] of options) {
      if ((used & spent) !== 0) continue;
      const at = used | spent;
      next.set(at, Math.max(next.get(at) ?? 0, value + gain));
    }
  return next;
}

function kept(
  turn: Pick<Turn, "planned" | "once">,
  { without, keeps }: Keeping
): number {
  const bits = resourceBits(turn, without);
  let best = new Map([[0, 0]]);
  for (const [id, list] of turn.planned) {
    if (without.has(id)) continue;
    const allowed = list.filter((p) => keeps(p));
    best = withOptions(best, optionsOf(id, allowed, bits));
  }
  return Math.max(...best.values());
}

export const turnLeft = (turn: Turn, player: Player): number =>
  kept(turn, { without: new Set([player.id]), keeps: every });

export const leftAfterPickup = (turn: Turn, player: Player): number =>
  kept(turn, { without: new Set([player.id]), keeps: (p) => !p.pickup });

function keptAfter(turn: Turn, plan: Activation): number {
  const used = turn.once.has(plan.action) ? plan.action : null;
  const pickup = pickupSquare(plan) !== undefined;
  const named = new Set([plan.player.id, ...matesOf(plan)]);
  return kept(turn, {
    without: new Set([plan.player.id, ...partnersOf(plan)]),
    keeps: (p) =>
      !(pickup && p.pickup) &&
      p.action !== used &&
      p.mates.every((mate) => !named.has(mate)),
  });
}

type Tie = (a: Activation, b: Activation) => number;

export function rankTurn(
  plans: Activation[],
  turn: Turn,
  tie: Tie
): Activation[] {
  return plans
    .map((plan) => {
      const value =
        plan.value + keptAfter(turn, plan) + optionValue(turn, plan);
      return { own: plan.value, plan: { ...plan, value, own: plan.value } };
    })
    .sort(
      (a, b) =>
        b.plan.value - a.plan.value || b.own - a.own || tie(a.plan, b.plan)
    )
    .map(({ plan }) => plan);
}

export function chargeMoves(
  plans: readonly Activation[],
  turn: Turn
): Activation[] {
  return plans
    .map((plan) => {
      const route = "route" in plan.intent ? plan.intent.route : null;
      const lost = turnLeft(turn, plan.player);
      return { ...plan, value: plan.value - (route ? fallRisk(route) : 0) * lost };
    })
    .filter((plan) => plan.value > 0);
}
