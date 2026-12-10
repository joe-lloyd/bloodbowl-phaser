import {
  type FieldPlayer as Player,
  type Board,
  type Square,
  distance,
  firstBall,
  standing,
} from "./board";
import { type ActionType } from "../../types/events";
import type { Activation, Declared } from "./activations";
import type { Context } from "./activationContext";

interface Planned {
  action: ActionType;
  mates: readonly string[];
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

function matesOf(plan: Activation): string[] {
  const mate = mateOf(plan);
  const { intent } = plan;
  const launcher = intent.kind === "handoff" ? intent.launcher : null;
  return [mate, launcher?.id ?? null].filter((id) => id !== null);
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
        mates: matesOf(plan),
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

function withOnce(
  best: ReadonlyMap<number, number>,
  extra: readonly number[]
): Map<number, number> {
  const next = new Map(best);
  for (const [used, value] of best)
    for (const [k, gain] of extra.entries()) {
      const bit = 1 << k;
      if (gain <= 0 || (used & bit) !== 0) continue;
      next.set(used | bit, Math.max(next.get(used | bit) ?? 0, value + gain));
    }
  return next;
}

function kept(
  { planned, once }: Pick<Turn, "planned" | "once">,
  { without, keeps }: Keeping
): number {
  const actions = [...once];
  let sum = 0;
  let best = new Map([[0, 0]]);
  for (const [id, list] of planned) {
    if (without.has(id)) continue;
    const allowed = list.filter((p) => keeps(p));
    const base = top(allowed, (p) => !once.has(p.action));
    sum += base;
    best = withOnce(
      best,
      actions.map((a) => top(allowed, (p) => p.action === a) - base)
    );
  }
  return sum + Math.max(...best.values());
}

export const turnLeft = (turn: Turn, player: Player): number =>
  kept(turn, { without: new Set([player.id]), keeps: every });

function keptAfter(turn: Turn, plan: Activation): number {
  const used = turn.once.has(plan.action) ? plan.action : null;
  const mate = mateOf(plan);
  const thrown = plan.intent.kind === "throw-teammate" ? mate : null;
  return kept(turn, {
    without: new Set([plan.player.id, ...(thrown ? [thrown] : [])]),
    keeps: (p) =>
      p.action !== used &&
      !p.mates.includes(plan.player.id) &&
      (mate === null || !p.mates.includes(mate)),
  });
}

type Tie = (a: Activation, b: Activation) => number;

export function rankTurn(
  plans: Activation[],
  turn: Turn,
  tie: Tie
): Declared[] {
  const left = new Map<string, number>();
  const leftFor = (player: Player) => {
    let value = left.get(player.id);
    if (value === undefined) left.set(player.id, (value = turnLeft(turn, player)));
    return value;
  };
  return plans
    .map((plan) => {
      const value =
        plan.value + keptAfter(turn, plan) + optionValue(turn, plan);
      return { own: plan.value, plan: { ...plan, value, turnLeft: leftFor(plan.player) } };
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
      return { ...plan, value: plan.value - (1 - (route?.chance ?? 1)) * lost };
    })
    .filter((plan) => plan.value > 0);
}
