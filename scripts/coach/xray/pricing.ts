import { setImmediate } from "node:timers/promises";
import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { enumerateDecision } from "../../../src/simulation/candidates";
import { GamePhase } from "../../../src/types/GameState";
import {
  availableActions,
  noteFor,
  plannerWeights,
} from "../../../src/simulation/ai/planner";
import {
  type Board,
  type FieldPlayer,
  type Square,
  key,
  pitchHeight,
  pitchWidth,
  readBoard,
  toGoal,
} from "../../../src/simulation/ai/board";
import {
  type Activation,
  type Available,
  type Role,
  type Tier,
  activations,
} from "../../../src/simulation/ai/activations";
import {
  context,
  type Context,
} from "../../../src/simulation/ai/activationContext";
import {
  type RoleSquare,
  roleSquares,
  roleWinners,
  squareWorth,
} from "../../../src/simulation/ai/repositionActivations";
import { activateStateFormat } from "../../../src/game/variants/activeMatch";
import {
  DEFAULT_WEIGHTS,
  type Weights,
  weightBounds,
} from "../../../src/simulation/ai/weights";

type WeightName = keyof Weights;
type Overrides = Partial<Record<WeightName, number>>;
export type Parts = Record<string, Partial<Record<WeightName, number>>>;

const isWeightName = (name: string): name is WeightName =>
  Object.hasOwn(DEFAULT_WEIGHTS, name);

export const WEIGHT_KEYS = Object.keys(DEFAULT_WEIGHTS).filter(isWeightName);

const OPTION_LIMIT = 16;
const NUDGE = 0.1;
const STRIP_SAMPLES = 12;
const BISECTIONS = 6;

export interface Position {
  game: HeadlessGame;
  teamId: string;
  available: Available;
  w: Weights;
}

export async function declarationOf(
  game: HeadlessGame
): Promise<Position | null> {
  const point = await enumerateDecision(game, null);
  const available = availableActions(point.candidates);
  const acting = game.ctx.gameService.getState().activePlayer?.action;
  if (
    point.phase !== GamePhase.PLAY ||
    point.pending ||
    acting ||
    available.size === 0
  )
    return null;
  return {
    game,
    teamId: point.teamId,
    available,
    w: plannerWeights({ game, point }),
  };
}

const boardOf = (pos: Position): Board => {
  activateStateFormat(pos.game.ctx.gameService.getState());
  return readBoard(pos.game, pos.teamId);
};

const planned = (pos: Position, w: Weights): Activation[] =>
  activations({ board: boardOf(pos), w, available: pos.available });

function targetOf({ intent }: Activation): FieldPlayer | null {
  if ("target" in intent) return intent.target;
  if ("to" in intent) return intent.to;
  if ("mate" in intent) return intent.mate;
  return "targets" in intent ? intent.targets[0] : null;
}

const routeOf = ({ intent }: Activation) =>
  "route" in intent ? intent.route : null;

const roleOf = ({ intent }: Activation) =>
  intent.kind === "reposition" ? intent.role : "";

export const planKey = (a: Activation): string =>
  [a.player.id, a.action, a.intent.kind, targetOf(a)?.id ?? "", roleOf(a)].join(
    "/"
  );

interface PricedOption {
  key: string;
  player: string;
  text: string;
  target: string | null;
  tier: Tier;
  value: number;
  own: number;
  path: Square[];
  also: Square[];
}

const optionOf = (a: Activation): PricedOption => ({
  key: planKey(a),
  player: a.player.id,
  text: noteFor(a),
  target: targetOf(a)?.id ?? null,
  tier: a.tier,
  value: a.value,
  own: a.own ?? a.value,
  path: routeOf(a)?.path ?? [],
  also: [],
});

export function priceOptions(
  pos: Position,
  overrides: Overrides
): PricedOption[] {
  const groups = new Map<string, PricedOption>();
  const list = planned(pos, { ...pos.w, ...overrides });
  for (const a of list) {
    const seen = groups.get(planKey(a));
    const end = routeOf(a)?.to;
    if (!seen) groups.set(planKey(a), optionOf(a));
    else if (end) seen.also.push(end);
  }
  return [...groups.values()].slice(0, OPTION_LIMIT);
}

function valuesByKey(list: readonly Activation[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const a of list) if (!out.has(planKey(a))) out.set(planKey(a), a.value);
  return out;
}

interface SplitArgs {
  pos: Position;
  overrides: Overrides;
  names: readonly WeightName[];
}

export async function splitParts({
  pos,
  overrides,
  names,
}: SplitArgs): Promise<Parts> {
  const w = { ...pos.w, ...overrides };
  const base = valuesByKey(planned(pos, w));
  const parts: Parts = {};
  for (const name of names) {
    if (w[name] === 0) continue;
    await setImmediate();
    const up = valuesByKey(
      planned(pos, { ...w, [name]: w[name] * (1 + NUDGE) })
    );
    for (const [k, value] of base) {
      const moved = up.get(k);
      if (moved !== undefined && moved !== value)
        (parts[k] ??= {})[name] = (moved - value) / NUDGE;
    }
  }
  return parts;
}

interface StripPoint {
  at: number;
  pick: string;
}

interface StripArgs {
  pos: Position;
  name: WeightName;
}

function scaleOf(name: WeightName): (t: number) => number {
  const [low, high] = weightBounds(name);
  return low > 0
    ? (t) => low * (high / low) ** t
    : (t) => low + (high - low) * t;
}

export function pickStrip({ pos, name }: StripArgs): StripPoint[] {
  const scale = scaleOf(name);
  const pickAt = (t: number): StripPoint => {
    const top = planned(pos, { ...pos.w, [name]: scale(t) })[0];
    return { at: scale(t), pick: top ? planKey(top) : "" };
  };
  const points = Array.from({ length: STRIP_SAMPLES + 1 }, (_, i) => ({
    t: i / STRIP_SAMPLES,
    ...pickAt(i / STRIP_SAMPLES),
  }));
  const edges = points.slice(1).flatMap((right, i) => {
    const left = points[i];
    return left && left.pick !== right.pick
      ? edgeBetween({ left, right, pickAt })
      : [];
  });
  return [...points, ...edges]
    .map(({ at, pick }) => ({ at, pick }))
    .sort((a, b) => a.at - b.at);
}

interface Edge {
  left: StripPoint & { t: number };
  right: StripPoint & { t: number };
  pickAt: (t: number) => StripPoint;
}

function edgeBetween({ left, right, pickAt }: Edge): StripPoint[] {
  let [low, high] = [left, right];
  for (let step = 0; step < BISECTIONS; step++) {
    const t = (low.t + high.t) / 2;
    const mid = { t, ...pickAt(t) };
    if (mid.pick === low.pick) low = mid;
    else high = mid;
  }
  return [low, high];
}

interface Cell {
  x: number;
  y: number;
  worth: number;
  role: Role | null;
  reach: number | null;
}

interface HeatArgs {
  c: Context;
  player: FieldPlayer;
  squares: readonly RoleSquare[];
}

function heatOf({ c, player, squares }: HeatArgs): Cell[] {
  const worth = squareWorth(c, player, squares);
  const roles = roleWinners(player, squares);
  const routes = c.moveRoutes(player);
  const cells: Cell[] = [];
  for (let x = 0; x < pitchWidth(); x++)
    for (let y = 0; y < pitchHeight(); y++) {
      const at = { x, y };
      const cell = {
        ...at,
        worth: worth(at),
        role: roles.get(key(at))?.role ?? null,
        reach: routes.get(key(at))?.chance ?? null,
      };
      if (cell.role || cell.reach !== null || Math.abs(cell.worth) >= 0.05)
        cells.push(cell);
    }
  return cells;
}

export function heatMaps(
  pos: Position,
  overrides: Overrides
): Record<string, Cell[]> {
  const board = boardOf(pos);
  const c = context({
    board,
    w: { ...pos.w, ...overrides },
    available: pos.available,
  });
  const squares = roleSquares(c);
  const movers = board.ours.filter((p) => pos.available.get(p.id)?.has("move"));
  return Object.fromEntries(
    movers.map((player) => [player.id, heatOf({ c, player, squares })])
  );
}

export function pitchOf(pos: Position) {
  const board = boardOf(pos);
  const ahead = { x: pitchWidth() - 1, y: 0 };
  return {
    us: board.us,
    width: pitchWidth(),
    height: pitchHeight(),
    attacks:
      toGoal(board, ahead) === 0 ? ("right" as const) : ("left" as const),
    players: board.everyone.map((p) => ({
      id: p.id,
      ours: p.teamId === board.us,
      name: p.playerName,
      number: p.number,
      x: p.gridPosition.x,
      y: p.gridPosition.y,
      standing: p.status,
      stats: { ...p.stats },
      skills: p.skills.map((s) => s.type),
    })),
    balls: ballsOf(board),
  };
}

function ballsOf(board: Board) {
  const out: (Square & { carrier: string | null })[] = [];
  for (const ball of board.balls)
    if (ball.kind !== "none")
      out.push({
        ...ball.at,
        carrier: ball.kind === "carried" ? ball.carrier.id : null,
      });
  return out;
}
