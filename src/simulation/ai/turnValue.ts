import {
  type FieldPlayer as Player,
  type Board,
  type Square,
  distance,
  firstBall,
  standing,
} from "./board";
import { type ActionType } from "../../types/events";
import type { Activation } from "./activations";
import type { Context } from "./activationContext";

interface Planned {
  action: ActionType;
  mate: string | null;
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

const SPENDS_MATE: ReadonlySet<Activation["intent"]["kind"]> = new Set([
  "throw-teammate",
  "fumblerooski",
]);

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
        mate: mateOf(plan),
        value: plan.value,
      })),
    ])
  );
  const total = [...planned.values()].reduce(
    (sum, list) => sum + top(list, every),
    0
  );
  const ball = firstBall(board);
  return {
    planned,
    total,
    once: onceActions(board),
    reactors: reactorsOf(board, planned),
    ball: ball.kind === "none" ? null : ball.at,
    keptBack: c.w.keptBack,
  };
}

export const turnLeft = (turn: Turn, player: Player): number =>
  turn.total - top(turn.planned.get(player.id) ?? [], every);

function spoiled(turn: Turn, plan: Activation): number {
  const used = turn.once.has(plan.action) ? plan.action : null;
  const mate = mateOf(plan);
  const keeps = (p: Planned) =>
    p.action !== used &&
    p.mate !== plan.player.id &&
    (mate === null || p.mate !== mate);
  const thrown = SPENDS_MATE.has(plan.intent.kind) ? mate : null;
  let lost = 0;
  for (const [id, list] of turn.planned) {
    if (id === plan.player.id) continue;
    lost += top(list, every) - (id === thrown ? 0 : top(list, keeps));
  }
  return lost;
}

type Tie = (a: Activation, b: Activation) => number;

export function rankTurn(
  plans: Activation[],
  turn: Turn,
  tie: Tie
): Activation[] {
  return plans
    .map((plan) => {
      const best = top(turn.planned.get(plan.player.id) ?? [], every);
      const value =
        turn.total +
        (plan.value - best) -
        spoiled(turn, plan) +
        optionValue(turn, plan);
      return { own: plan.value, plan: { ...plan, value } };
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
