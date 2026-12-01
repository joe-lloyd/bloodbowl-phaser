import { activeRules } from "@/game/variants/activeMatch";
import { NumberTable } from "./numberTable";
import { type FieldPlayer as Player } from "./board";
import {
  type Player as RosterPlayer,
  PlayerStatus,
  hasTackleZone,
} from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { requiredRoll } from "../../game/rules/rollTargets";
import {
  dodgeTarget,
  markingPlayers,
  pickupTarget,
  rushRollModifier,
  secureBallTarget,
} from "../../game/rules/rollPreview";
import { breakTackleBonus } from "../../game/skills/rules/BreakTackleRule";
import { souvenirModifier } from "../../game/inducements/souvenirModifiers";
import { rushAllowance, standUpCost } from "../../game/skills/movement";
import { withDriveModifiers } from "../../game/kickoff/driveEffects";
import {
  type Board,
  pitchHeight,
  type Square,
  pitchWidth,
  distance,
  key,
  looseBallKey,
  neighbours,
  otherBallKeys,
  toGoal,
} from "./board";
import { CERTAIN, type Chance, type RollTarget, chain } from "./chance";
import { activeLayout } from "../../game/variants/activeMatch";
import { barricadeBetween } from "../../game/rules/pitchSquares";
import { RECKLESS_CROSSING_TARGET } from "../../game/rules/barricades";
import { jumpTarget } from "../../game/rules/rollPreview";
import { type JumpEdge, jumpEdges, noJumps } from "./jumps";

const NO_ROLLS: RollTarget[] = [];

export interface Route {
  to: Square;

  path: Square[];
  squares: number;
  rolls: RollTarget[];
  chance: Chance;
}

const square = (k: number): Square => ({
  x: k % pitchWidth(),
  y: Math.floor(k / pitchWidth()),
});

interface StepRollsArgs {
  board: Board;
  player: Player;
  from: Square;
  to: Square;
  rush: boolean;
  securing: boolean;
  dodgeBonus: number;
}

const rushRoll = (board: Board, player: Player): RollTarget => ({
  kind: "rush",
  target: rushTarget(board, player),
});

function landingRolls({ board, player, to, securing }: StepRollsArgs): RollTarget[] {
  if (looseBallKey(board) !== key(to)) return [];
  return [
    {
      kind: securing ? "secure" : "pickup",
      target: (securing ? secureBallTarget : pickupTarget)(
        player,
        to,
        board.theirs,
        board.gs.getState()
      ),
    },
  ];
}

function stepRolls(step: StepRollsArgs): RollTarget[] {
  const { board, player, from, to, rush, dodgeBonus } = step;
  const rolls: RollTarget[] = rush ? [rushRoll(board, player)] : [];
  if (board.marks.getUint8(key(from)) > 0) {
    rolls.push(dodgeRoll(board, player, { from, to, bonus: dodgeBonus }));
  }
  if (barricadeBetween(from, to))
    rolls.push({ kind: "barricade", target: RECKLESS_CROSSING_TARGET });
  return [...rolls, ...landingRolls(step)];
}

function jumpRolls(step: StepRollsArgs, secondRush: boolean): RollTarget[] {
  const { board, player, from, to } = step;
  const rushes = [step.rush, secondRush]
    .filter(Boolean)
    .map(() => rushRoll(board, player));
  const jump: RollTarget = {
    kind: "jump",
    target: jumpTarget({ player, from, to, opponents: board.theirs }),
  };
  return [...rushes, jump, ...landingRolls(step)];
}

export function movesLeft(
  board: Board,
  player: RosterPlayer,
  extraUsed = 0
): [number, number] {
  const fielded = withDriveModifiers(player, board.gs.getState());
  let used = board.gs.getMovementUsed(player.id) + extraUsed;
  if (player.status === PlayerStatus.PRONE) used += standUpCost(fielded);
  const ma = fielded.stats.MA;
  const rushes = rushAllowance(fielded) - Math.max(0, used - ma);
  return [Math.max(0, ma - used), Math.max(0, rushes)];
}

const MAX_STEPS = 16;

interface RouteGrid {
  cells: number;
  bestAt: NumberTable;
  parentAt: NumberTable;
  neighbours: number[][];
  crossings: Set<number>;
}

const routeGrids = new Map<string, RouteGrid>();

function routeGrid(): RouteGrid {
  const { venue } = activeLayout();
  const cached = routeGrids.get(venue);
  if (cached) return cached;
  const cells = pitchWidth() * pitchHeight();
  const grid: RouteGrid = {
    cells,
    bestAt: new NumberTable(MAX_STEPS + 1, cells),
    parentAt: new NumberTable(MAX_STEPS + 1, cells),
    neighbours: Array.from({ length: cells }, (_, cell) =>
      neighbours(square(cell)).map((element) => key(element))
    ),
    crossings: barricadeCrossings(cells),
  };
  routeGrids.set(venue, grid);
  return grid;
}

function barricadeCrossings(cells: number): Set<number> {
  const crossings = new Set<number>();
  for (let cell = 0; cell < cells; cell++) {
    const around = neighbours(square(cell));
    for (const next of around)
      if (barricadeBetween(square(cell), next))
        crossings.add(cell * cells + key(next));
  }
  return crossings;
}

const RECKLESS_CHANCE = (7 - RECKLESS_CROSSING_TARGET) / 6;

const rollChance = (target: number) =>
  (7 - Math.min(6, Math.max(2, target))) / 6;

interface Search {
  board: Board;

  ballKey: number;
  otherBalls: ReadonlySet<number>;
  rush: number;

  dodgeInto: DataView;
  firstDodgeInto: DataView;
  tailed: ReadonlySet<number>;
  pickup: number;
  titchy: readonly Square[];
  jumps: (from: Square) => readonly JumpEdge[];
}

function titchyMarkers(board: Board): Square[] {
  return board.theirs
    .filter((o) => hasTackleZone(o) && hasSkill(o.skills, SkillType.TITCHY))
    .map((o) => o.gridPosition);
}

function dodgeMarks(
  board: Board,
  titchy: readonly Square[],
  to: Square
): number {
  const marks = board.marks.getUint8(key(to));
  return marks - titchy.filter((at) => distance(at, to) === 1).length;
}

function ownDodgeBonus(player: Player): number {
  return (
    (hasSkill(player.skills, SkillType.TWO_HEADS) ? 1 : 0) +
    (hasSkill(player.skills, SkillType.TITCHY) ? 1 : 0)
  );
}

const souvenirDodge = (board: Board, player: RosterPlayer) =>
  souvenirModifier(board.gs.getState(), player.id, "dodge");

export function rushTarget(board: Board, player: RosterPlayer): number {
  return requiredRoll(
    activeRules().rushTarget,
    rushRollModifier(board.gs.getState(), player)
  );
}

const MARK_ROWS = 9;

const breakTackleFor = (board: Board, player: RosterPlayer) =>
  board.gs.getRerollArbiter().onceAvailable(player, SkillType.BREAK_TACKLE)
    ? breakTackleBonus(player)
    : 0;

function tailedSquares(board: Board): Set<number> {
  const tails = board.theirs.filter((o) =>
    hasSkill(o.skills, SkillType.PREHENSILE_TAIL)
  );
  const around = tails.flatMap((o) => neighbours(o.gridPosition));
  return new Set(
    around
      .filter((at) => markingPlayers(at, tails).length > 0)
      .map((at) => key(at))
  );
}

interface DodgeStep {
  first: boolean;
  from: number;
  to: number;
}

function dodgeChance(search: Search, { first, from, to }: DodgeStep): number {
  const table = first ? search.firstDodgeInto : search.dodgeInto;
  const marks = dodgeMarks(search.board, search.titchy, square(to));
  const row = (search.tailed.has(from) ? MARK_ROWS : 0) + marks;
  return table.getFloat64(row * 8);
}

function searchFor(board: Board, player: Player, securing: boolean): Search {
  const ballKey = looseBallKey(board);

  const rush = rollChance(rushTarget(board, player));
  const stunty = hasSkill(player.skills, SkillType.STUNTY);
  const twoHeads = ownDodgeBonus(player) + souvenirDodge(board, player);
  const dodgeInto = (bonus: number) => {
    const table = new DataView(new ArrayBuffer(MARK_ROWS * 2 * 8));
    for (let row = 0; row < MARK_ROWS * 2; row++) {
      const marks = row % MARK_ROWS;
      const tail = row < MARK_ROWS ? 0 : 1;
      const modifier = (stunty ? 0 : -marks) + twoHeads + bonus - tail;
      table.setFloat64(row * 8, rollChance(requiredRoll(player.stats.AG, modifier)));
    }
    return table;
  };
  const pickup =
    ballKey >= 0
      ? rollChance(
          (securing ? secureBallTarget : pickupTarget)(
            player,
            square(ballKey),
            board.theirs,
            board.gs.getState()
          )
        )
      : 1;
  return {
    board,
    ballKey,
    otherBalls: otherBallKeys(board),
    rush,
    dodgeInto: dodgeInto(0),
    firstDodgeInto: dodgeInto(breakTackleFor(board, player)),
    tailed: tailedSquares(board),
    pickup,
    titchy: titchyMarkers(board),
    jumps: jumpEdges(board, player),
  };
}

interface RelaxArgs {
  search: Search;
  k: number;
  cell: number;
  p: number;
  stepRush: number;
  neighbours: number[];
}

function relax({ search, k, cell, p, stepRush, neighbours }: RelaxArgs): void {
  const { board, ballKey } = search;
  const { bestAt, parentAt, crossings, cells } = routeGrid();
  const leavesZone = board.marks.getUint8(cell) > 0;
  for (const next of neighbours) {
    if (board.occupant[next] !== undefined || search.otherBalls.has(next))
      continue;
    let chance = stepRush;
    if (crossings.has(cell * cells + next)) chance *= RECKLESS_CHANCE;
    if (leavesZone)
      chance *= dodgeChance(search, { first: k === 0, from: cell, to: next });
    if (next === ballKey) chance *= search.pickup;
    const q = p * chance;
    if (!(q > bestAt.get(k + 1, next))) {
      continue;
    }

    bestAt.set(k + 1, next, q);
    parentAt.set(k + 1, next, cell);
  }
}

interface JumpArgs {
  search: Search;
  k: number;
  cell: number;
  p: number;
  moves: { normal: number; steps: number };
}

const rushesAt = (k: number, normal: number, rush: number) =>
  (k >= normal ? rush : 1) * (k + 1 >= normal ? rush : 1);

function relaxJumps({ search, k, cell, p, moves }: JumpArgs): void {
  if (k + 2 > moves.steps) return;
  const { bestAt, parentAt } = routeGrid();
  const rushes = rushesAt(k, moves.normal, search.rush);
  const edges = search.jumps(square(cell));
  for (const { to, target } of edges) {
    const next = key(to);
    if (search.otherBalls.has(next)) continue;
    const landing = next === search.ballKey ? search.pickup : 1;
    const q = p * rushes * rollChance(target) * landing;
    if (!(q > bestAt.get(k + 2, next))) continue;
    bestAt.set(k + 2, next, q);
    parentAt.set(k + 2, next, -(cell + 1));
  }
}

interface SpreadArgs {
  search: Search;
  start: Square;
  steps: number;
  normal: number;
}

function spread({ search, start, steps, normal }: SpreadArgs): void {
  const { bestAt, neighbours: NEIGHBOURS } = routeGrid();
  bestAt.fillRows(steps + 1, -1);
  bestAt.set(0, key(start), 1);
  for (let k = 0; k < steps; k++) {
    const stepRush = k >= normal ? search.rush : 1;
    for (const [cell, neighbours] of NEIGHBOURS.entries()) {
      const p = bestAt.get(k, cell);
      if (p < 0 || (cell === search.ballKey && k > 0)) continue;
      relax({
        search: search,
        k: k,
        cell: cell,
        p: p,
        stepRush: stepRush,
        neighbours,
      });
      relaxJumps({ search, k, cell, p, moves: { normal, steps } });
    }
  }
}

function pathTo(cell: number, steps: number): Square[] {
  const path: Square[] = [];
  const { parentAt } = routeGrid();
  for (let k = steps, c = cell; k > 0; ) {
    path.push(square(c));
    const parent = parentAt.get(k, c);
    c = parent < 0 ? -parent - 1 : parent;
    k -= parent < 0 ? 2 : 1;
  }
  return [...path].reverse();
}

function bestStepCount(cell: number, steps: number): number {
  let bestK = -1;
  const { bestAt } = routeGrid();
  for (let k = 1; k <= steps; k++)
    if (bestAt.get(k, cell) > (bestK < 0 ? 0 : bestAt.get(bestK, cell) + 1e-9))
      bestK = k;
  return bestK;
}

interface PathRollsArgs {
  board: Board;
  player: Player;
  start: Square;
  path: Square[];
  normal: number;
  securing: boolean;
}

function pathRolls({
  board,
  player,
  start,
  path,
  normal,
  securing,
}: PathRollsArgs): RollTarget[] {
  const rolls: RollTarget[] = [];
  const breakTackle = breakTackleFor(board, player);
  let from = start;
  let used = 0;
  for (const to of path) {
    const dodged = rolls.some((roll) => roll.kind === "dodge");
    const dodgeBonus = dodged ? 0 : breakTackle;
    const step = { board, player, from, to, rush: used >= normal, securing, dodgeBonus };
    if (distance(from, to) === 2) {
      rolls.push(...jumpRolls(step, used + 1 >= normal));
      used += 2;
    } else {
      rolls.push(...stepRolls(step));
      used += 1;
    }
    from = to;
  }
  return rolls;
}

interface RoutePlan {
  board: Board;
  player: Player;
  start: Square;
  steps: number;
  normal: number;
  securing: boolean;
}

function searchRoutes(plan: RoutePlan, search: Search): Map<number, Route> {
  const { board, player, start, steps, normal, securing } = plan;
  spread({ search, start, steps, normal });
  const out = new Map<number, Route>();
  const { bestAt, cells } = routeGrid();
  for (let cell = 0; cell < cells; cell++) {
    if (cell === key(start)) continue;
    const bestK = bestStepCount(cell, steps);
    if (bestK < 0) continue;
    const path = pathTo(cell, bestK);
    const rolls =
      bestAt.get(bestK, cell) === 1
        ? NO_ROLLS
        : pathRolls({ board, player, start, path, normal, securing });
    out.set(cell, {
      to: square(cell),
      path,
      squares: bestK,
      rolls,
      chance: rolls.length > 0
        ? chain({
            player: player,
            rolls: rolls,
            teamReroll: false,
            available: (skill) =>
              board.gs.getRerollArbiter().skillRerollAvailable(player, skill),
          })
        : CERTAIN,
    });
  }
  return out;
}

const WALK_REROLLS = [SkillType.DODGE, SkillType.SURE_FEET] as const;

const mayRerollWalk = (board: Board, player: Player) =>
  WALK_REROLLS.some(
    (skill) =>
      hasSkill(player.skills, skill) &&
      board.gs.getRerollArbiter().skillRerollAvailable(player, skill)
  );

const jumps = (route: Route) => route.rolls.some(({ kind }) => kind === "jump");

interface RoutesForArgs {
  board: Board;
  player: Player;
  securing?: boolean;
  extraUsed?: number;
}

export function routesFor({
  board,
  player,
  securing = false,
  extraUsed = 0,
}: RoutesForArgs): Map<number, Route> {
  const [normal, rushes] = movesLeft(board, player, extraUsed);
  const plan = {
    board,
    player,
    start: player.gridPosition,
    steps: Math.min(MAX_STEPS, normal + rushes),
    normal,
    securing,
  };
  const search = searchFor(board, player, securing);
  const routes = searchRoutes(plan, search);
  if (!mayRerollWalk(board, player)) return routes;
  const jumping = [...routes].filter(([, route]) => jumps(route));
  if (jumping.length === 0) return routes;
  const walks = searchRoutes(plan, { ...search, jumps: noJumps });
  for (const [cell, route] of jumping) {
    const walk = walks.get(cell);
    if (walk && walk.chance >= route.chance) routes.set(cell, walk);
  }
  return routes;
}

function nextTurnMoves(
  board: Board,
  player: RosterPlayer
): [number, number] {
  const fielded = withDriveModifiers(player, board.gs.getState());
  return [fielded.stats.MA, rushAllowance(fielded)];
}

function nextTurnSteps(board: Board, player: Player) {
  const [normal, rushes] = nextTurnMoves(board, player);
  return { normal, steps: Math.min(MAX_STEPS, normal + rushes) };
}

export function carryChances(
  board: Board,
  player: Player
): (at: Square) => Chance {
  const { normal, steps } = nextTurnSteps(board, player);
  const search = searchFor(board, player, false);
  spread({ search, start: player.gridPosition, steps, normal });
  const { bestAt, cells } = routeGrid();
  const best = Array.from({ length: cells }, (_, cell) => {
    let chance = 0;
    for (let k = 0; k <= steps; k++) chance = Math.max(chance, bestAt.get(k, cell));
    return chance;
  });
  return (at) => best[key(at)] ?? 0;
}

interface GoalField {
  odds: NumberTable;
  next: NumberTable;
  goal: readonly boolean[];
}

interface BackStep {
  search: Search;
  k: number;
  normal: number;
  self: number;
}

function backStepOdds(step: BackStep, cell: number, next: number): Chance {
  const { search, k, normal } = step;
  const { crossings, cells } = routeGrid();
  const rush = k >= normal ? search.rush : 1;
  const crossing = crossings.has(cell * cells + next) ? RECKLESS_CHANCE : 1;
  const dodge =
    search.board.marks.getUint8(cell) > 0
      ? dodgeChance(search, { first: k === 0, from: cell, to: next })
      : 1;
  return rush * crossing * dodge;
}

function bestBackStep(step: BackStep, odds: NumberTable, cell: number) {
  const { board, otherBalls } = step.search;
  let best = { chance: 0, to: -1 };
  const around = routeGrid().neighbours[cell] ?? [];
  for (const next of around) {
    const taken = board.occupant[next] !== undefined && next !== step.self;
    if (taken || otherBalls.has(next)) continue;
    const chance = backStepOdds(step, cell, next) * odds.get(step.k + 1, next);
    if (chance > best.chance) best = { chance, to: next };
  }
  return best;
}

function goalField(board: Board, player: Player): GoalField {
  const { normal, steps } = nextTurnSteps(board, player);
  const { cells } = routeGrid();
  const search = searchFor(board, player, false);
  const odds = new NumberTable(steps + 1, cells);
  const next = new NumberTable(steps + 1, cells);
  const goal = Array.from({ length: cells }, (_, cell) => toGoal(board, square(cell)) === 0);
  const self = key(player.gridPosition);
  for (let k = steps; k >= 0; k--) {
    const step = { search, k, normal, self };
    for (let cell = 0; cell < cells; cell++) {
      if (goal[cell] || k === steps) {
        odds.set(k, cell, goal[cell] ? 1 : 0);
        continue;
      }
      const best = bestBackStep(step, odds, cell);
      odds.set(k, cell, best.chance);
      next.set(k, cell, best.to);
    }
  }
  return { odds, next, goal };
}

function goalPath(field: GoalField, from: number): Square[] {
  const path: Square[] = [];
  for (let k = 0, cell = from; cell >= 0 && !field.goal[cell]; k++) {
    cell = field.next.get(k, cell);
    path.push(square(cell));
  }
  return path;
}

export function scoreChances(
  board: Board,
  player: Player
): (from: Square) => Chance {
  const field = goalField(board, player);
  const { normal } = nextTurnSteps(board, player);
  const rerolls = WALK_REROLLS.some((skill) => hasSkill(player.skills, skill));
  const priced = new Map<number, Chance>();
  const price = (cell: number, start: Square) =>
    chain({
      player,
      rolls: pathRolls({
        board,
        player,
        start,
        path: goalPath(field, cell),
        normal,
        securing: false,
      }),
      teamReroll: false,
    });
  return (from) => {
    const cell = key(from);
    const raw = field.odds.get(0, cell);
    if (!rerolls || raw === 0 || raw === 1) return raw;
    const known = priced.get(cell) ?? price(cell, from);
    priced.set(cell, known);
    return known;
  };
}

export function withTeamReroll(
  routes: Map<number, Route>,
  player: RosterPlayer,
  available?: (skill: SkillType) => boolean
): Map<number, Route> {
  const out = new Map<number, Route>();
  for (const [cell, route] of routes)
    out.set(
      cell,
      route.rolls.length > 0
        ? {
            ...route,
            chance: chain({
              player: player,
              rolls: route.rolls,
              teamReroll: true,
              available: available,
            }),
          }
        : route
    );
  return out;
}

function dodgeRoll(
  board: Board,
  player: Player,
  { from, to, bonus }: { from: Square; to: Square; bonus: number }
): RollTarget {
  const tackled = board.theirs.some(
    (o) =>
      hasTackleZone(o) &&
      hasSkill(o.skills, SkillType.TACKLE) &&
      distance(o.gridPosition, from) === 1
  );
  const modifier = bonus + souvenirDodge(board, player);
  return {
    kind: "dodge",
    target: dodgeTarget(player, { from, to }, board.theirs, modifier),
    ...(tackled && { noSkillReroll: true as const }),
  };
}
