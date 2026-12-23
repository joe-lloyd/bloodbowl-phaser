import { activeLayout, activeRules } from "../../game/variants/activeMatch";
import { type Player as RosterPlayer, hasTackleZone } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { requiredRoll } from "../../game/rules/rollTargets";
import {
  dodgeTargetsFor,
  pickupTarget,
  rushRollModifier,
  secureBallTarget,
} from "../../game/rules/rollPreview";
import { barricadeBetween } from "../../game/rules/pitchSquares";
import { breakTackleBonus } from "../../game/skills/rules/BreakTackleRule";
import { souvenirModifier } from "../../game/inducements/souvenirModifiers";
import {
  type Board,
  type FieldPlayer,
  type Square,
  key,
  looseBallKey,
  neighbours,
  otherBallKeys,
  pitchHeight,
  pitchWidth,
} from "./board";
import { type Chance, type MovementCheck, type Rerolls, d6, rerollsFor } from "./chance";
import { type JumpEdge, jumpEdges, takeoffSquares } from "./jumps";

export const MAX_STEPS = 16;
export const MARK_ROWS = 9;
const TAILED = 1;
const LEAVING_ROWS = 2;
export const FIRST_DODGE = MARK_ROWS * LEAVING_ROWS;

export interface RouteGrid {
  cells: number;
  width: number;
  starts: Int32Array;
  ends: Int32Array;
  crossing: Uint8Array;
  best: Float64Array;
  bestSteps: Uint8Array;
  parent: Int32Array;
  blocked: Uint8Array;
}

export const squareAt = (cell: number, width: number): Square => ({
  x: cell % width,
  y: Math.floor(cell / width),
});

function buildGrid(): RouteGrid {
  const width = pitchWidth();
  const cells = width * pitchHeight();
  const starts = new Int32Array(cells + 1);
  const ends: number[] = [];
  const crossing: number[] = [];
  for (let cell = 0; cell < cells; cell++) {
    starts[cell] = ends.length;
    const from = squareAt(cell, width);
    for (const next of neighbours(from)) {
      ends.push(key(next));
      crossing.push(barricadeBetween(from, next) ? 1 : 0);
    }
  }
  starts[cells] = ends.length;
  const rows = (MAX_STEPS + 1) * cells;
  return {
    cells,
    width,
    starts,
    ends: Int32Array.from(ends),
    crossing: Uint8Array.from(crossing),
    best: new Float64Array(rows),
    bestSteps: new Uint8Array(cells),
    parent: new Int32Array(rows),
    blocked: new Uint8Array(cells),
  };
}

const grids = new Map<string, RouteGrid>();

export function routeGrid(): RouteGrid {
  const { venue } = activeLayout();
  const cached = grids.get(venue);
  if (cached) return cached;
  const grid = buildGrid();
  grids.set(venue, grid);
  return grid;
}

export function rushTarget(board: Board, player: RosterPlayer): number {
  return requiredRoll(
    activeRules().rushTarget,
    rushRollModifier(board.gs.getState(), player)
  );
}

interface Roll {
  target: number;
  chance: Chance;
}

interface Landing extends Roll {
  kind: "pickup" | "secure";
}

interface LeavingSquares {
  marks: DataView;
  leaving: Uint8Array;
  tackled: Uint8Array;
  dives: Uint8Array | undefined;
  grip: Float64Array | undefined;
  jumpGrip: Float64Array | undefined;
}

interface EnteringSquares {
  boardMarks: Int8Array;
  markers: Uint8Array;
}

export interface SquareRules extends LeavingSquares, EnteringSquares {
  ballKey: number;
  otherBalls: ReadonlySet<number>;
  rush: Roll;
  landing: Landing;
  dodgeTargets: readonly number[];
  dodgeChances: readonly Chance[];
  diveChances: readonly Chance[] | undefined;
  steady: boolean;
  jumps: (from: Square) => readonly JumpEdge[];
  takeoff: Uint8Array;
  rerolls: Rerolls;
}

const breakTackleFor = (board: Board, player: RosterPlayer) =>
  board.gs.getRerollArbiter().onceAvailable(player, SkillType.BREAK_TACKLE)
    ? breakTackleBonus(player)
    : 0;

function dodgeTargets(board: Board, player: FieldPlayer, bonus = 0): number[] {
  const souvenir = souvenirModifier(board.gs.getState(), player.id, "dodge");
  const firstBonus = breakTackleFor(board, player);
  const targetFor = dodgeTargetsFor(player);
  const targets: number[] = [];
  for (let row = 0; row < FIRST_DODGE * 2; row++) {
    const marking = row % MARK_ROWS;
    const tail = Math.floor(row / MARK_ROWS) % LEAVING_ROWS === TAILED;
    const first = row >= FIRST_DODGE ? firstBonus : 0;
    targets.push(targetFor({ marking, tail }, first + souvenir + bonus));
  }
  return targets;
}

function landingFor(board: Board, player: FieldPlayer, securing: boolean): Landing {
  const kind = securing ? "secure" : "pickup";
  const ballKey = looseBallKey(board);
  if (ballKey < 0) return { kind, target: 7, chance: 1 };
  const target = (securing ? secureBallTarget : pickupTarget)(
    player,
    squareAt(ballKey, pitchWidth()),
    board.theirs,
    board.gs.getState()
  );
  return { kind, target, chance: d6(target) };
}

function around(grid: RouteGrid, at: Square): Int32Array {
  const cell = key(at);
  return grid.ends.subarray(grid.starts[cell] ?? 0, grid.starts[cell + 1] ?? 0);
}

function exitMarkers(board: Board, grid: RouteGrid) {
  const leaving = new Uint8Array(grid.cells);
  const tackled = new Uint8Array(grid.cells);
  let dives: Uint8Array | undefined;
  const tentacles: FieldPlayer[] = [];
  const mark = (map: Uint8Array, opponent: FieldPlayer) => {
    for (const cell of around(grid, opponent.gridPosition)) map[cell] = 1;
  };
  for (const opponent of board.theirs) {
    if (!hasTackleZone(opponent)) continue;
    const { skills } = opponent;
    if (hasSkill(skills, SkillType.PREHENSILE_TAIL)) mark(leaving, opponent);
    if (hasSkill(skills, SkillType.TACKLE)) mark(tackled, opponent);
    if (hasSkill(skills, SkillType.DIVING_TACKLE)) {
      dives ??= new Uint8Array(grid.cells);
      mark(dives, opponent);
    }
    if (hasSkill(skills, SkillType.TENTACLES)) tentacles.push(opponent);
  }
  return { leaving, tackled, dives, tentacles };
}

function grips(
  grid: RouteGrid,
  markers: FieldPlayer[],
  runner: FieldPlayer
): Float64Array | undefined {
  if (markers.length === 0) return undefined;
  const grip = new Float64Array(grid.cells);
  for (const opponent of markers) {
    const held = d6(6 + runner.stats.ST - opponent.stats.ST);
    for (const cell of around(grid, opponent.gridPosition)) grip[cell] ||= held;
  }
  return grip;
}

function leavingSquares(board: Board, grid: RouteGrid, player: FieldPlayer): LeavingSquares {
  const { leaving, tackled, dives, tentacles } = exitMarkers(board, grid);
  const jumpGrip = grips(grid, tentacles, player);
  const bySquare = (a: FieldPlayer, b: FieldPlayer) =>
    key(a.gridPosition) - key(b.gridPosition);
  const grip = tentacles.length > 1
    ? grips(grid, tentacles.sort(bySquare), player)
    : jumpGrip;
  return {
    marks: board.marks,
    leaving,
    tackled,
    dives,
    grip,
    jumpGrip,
  };
}

export function keptFeet(clear: Chance, steady: boolean, jump = false): Chance {
  return steady ? clear + (1 - clear - (jump ? 1 / 6 : 0)) / 6 : clear;
}

export function movementCheck(
  rules: SquareRules,
  clear: Chance,
  exit?: { from: number; jump?: true }
): MovementCheck | undefined {
  const { steady } = rules;
  if (!exit) return steady ? { grip: 0, clear, steady } : undefined;
  const holds = exit.jump ? rules.jumpGrip : rules.grip;
  const grip = holds?.[exit.from] ?? 0;
  if (steady || grip || rules.dives?.[exit.from]) return { grip, clear, steady };
  return undefined;
}

export function dodgeClear(rules: SquareRules, cell: number, row: number): Chance {
  const odds = rules.dives?.[cell] ? rules.diveChances : rules.dodgeChances;
  return odds?.[row] ?? 0;
}

function enteringSquares(board: Board, grid: RouteGrid): EnteringSquares {
  const { cells } = grid;
  const boardMarks = new Int8Array(cells);
  for (let cell = 0; cell < cells; cell++)
    boardMarks[cell] = board.marks.getUint8(cell);
  const markers = new Uint8Array(cells);
  for (const o of board.theirs) {
    if (!hasTackleZone(o)) continue;
    const titchy = hasSkill(o.skills, SkillType.TITCHY);
    for (const cell of around(grid, o.gridPosition)) {
      if (titchy) boardMarks[cell] = (boardMarks[cell] ?? 0) - 1;
      else markers[cell] = (markers[cell] ?? 0) + 1;
    }
  }
  return { boardMarks, markers };
}

export function squareRules(
  board: Board,
  player: FieldPlayer,
  securing: boolean
): SquareRules {
  const grid = routeGrid();
  const rush = rushTarget(board, player);
  const targets = dodgeTargets(board, player);
  const steady = hasSkill(player.skills, SkillType.STEADY_FOOTING);
  const leaving = leavingSquares(board, grid, player);
  return {
    ballKey: looseBallKey(board),
    otherBalls: otherBallKeys(board),
    rush: { target: rush, chance: keptFeet(d6(rush), steady) },
    landing: landingFor(board, player, securing),
    dodgeTargets: targets,
    dodgeChances: targets.map((target) => d6(target)),
    steady,
    diveChances: leaving.dives ? dodgeTargets(board, player, -2).map((target) => d6(target)) : undefined,
    ...leaving,
    ...enteringSquares(board, grid),
    jumps: jumpEdges(board, player, leaving.dives),
    takeoff: takeoffSquares(board, player),
    rerolls: rerollsFor({
      player,
      teamReroll: false,
      available: (skill) =>
        board.gs.getRerollArbiter().skillRerollAvailable(player, skill),
    }),
  };
}
