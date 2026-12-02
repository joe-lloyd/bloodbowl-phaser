import { activeLayout, activeRules } from "../../game/variants/activeMatch";
import { type Player as RosterPlayer, hasTackleZone } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { requiredRoll } from "../../game/rules/rollTargets";
import {
  dodgeTargetFor,
  pickupTarget,
  rushRollModifier,
  secureBallTarget,
} from "../../game/rules/rollPreview";
import { barricadeBetween } from "../../game/rules/pitchSquares";
import { breakTackleBonus } from "../../game/skills/rules/BreakTackleRule";
import { tentaclesHold } from "../../game/skills/rules/TentaclesRule";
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
  standing,
} from "./board";
import {
  CERTAIN,
  type Chance,
  type Rerolls,
  d6,
  faceShare,
  rerollsFor,
} from "./chance";
import { type JumpEdge, jumpEdges, takeoffSquares } from "./jumps";

export const MAX_STEPS = 16;
export const MARK_ROWS = 9;
const TAILED = 1;
const DIVED = 2;
const LEAVING_ROWS = 4;
export const FIRST_DODGE = MARK_ROWS * LEAVING_ROWS;

export interface RouteGrid {
  cells: number;
  width: number;
  starts: Int32Array;
  ends: Int32Array;
  crossing: Uint8Array;
  best: Float64Array;
  parent: Int32Array;
  blocked: Uint8Array;
  trail: Int32Array;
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
    parent: new Int32Array(rows),
    blocked: new Uint8Array(cells),
    trail: new Int32Array(cells * MAX_STEPS),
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
  leaves: Uint8Array;
  leaving: Uint8Array;
  tackled: Uint8Array;
  escape: Float64Array;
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
  jumps: (from: Square) => readonly JumpEdge[];
  takeoff: Uint8Array;
  rerolls: Rerolls;
}

const breakTackleFor = (board: Board, player: RosterPlayer) =>
  board.gs.getRerollArbiter().onceAvailable(player, SkillType.BREAK_TACKLE)
    ? breakTackleBonus(player)
    : 0;

function dodgeTargets(board: Board, player: FieldPlayer): number[] {
  const souvenir = souvenirModifier(board.gs.getState(), player.id, "dodge");
  const firstBonus = breakTackleFor(board, player);
  return Array.from({ length: FIRST_DODGE * 2 }, (_, row) => {
    const leaving = Math.floor(row / MARK_ROWS) % LEAVING_ROWS;
    return dodgeTargetFor(
      player,
      {
        marking: row % MARK_ROWS,
        tail: (leaving & TAILED) !== 0,
        dive: (leaving & DIVED) !== 0,
      },
      (row >= FIRST_DODGE ? firstBonus : 0) + souvenir
    );
  });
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

const withSkill = (players: readonly FieldPlayer[], skill: SkillType) =>
  players.filter((o) => hasSkill(o.skills, skill));

function markedBy(grid: RouteGrid, players: readonly FieldPlayer[]): Uint8Array {
  const marked = new Uint8Array(grid.cells);
  for (const o of players)
    for (const cell of around(grid, o.gridPosition)) marked[cell] = 1;
  return marked;
}

function escapes(
  board: Board,
  grid: RouteGrid,
  player: FieldPlayer
): Float64Array {
  const escape = new Float64Array(grid.cells).fill(CERTAIN);
  const grippers = withSkill(board.theirs.filter(standing), SkillType.TENTACLES);
  for (const gripper of grippers) {
    const slips = faceShare((roll) => !tentaclesHold(roll, gripper, player));
    for (const cell of around(grid, gripper.gridPosition))
      escape[cell] = Math.min(slips, escape[cell] ?? CERTAIN);
  }
  return escape;
}

function leavingSquares(
  board: Board,
  grid: RouteGrid,
  player: FieldPlayer
): LeavingSquares {
  const marking = board.theirs.filter(hasTackleZone);
  const upright = board.theirs.filter(standing);
  const tailed = markedBy(grid, withSkill(marking, SkillType.PREHENSILE_TAIL));
  const dived = markedBy(grid, withSkill(upright, SkillType.DIVING_TACKLE));
  return {
    leaves: Uint8Array.from({ length: grid.cells }, (_, cell) =>
      board.marks.getUint8(cell) > 0 ? 1 : 0
    ),
    leaving: tailed.map(
      (tail, cell) => tail * TAILED + (dived[cell] ?? 0) * DIVED
    ),
    tackled: markedBy(grid, withSkill(marking, SkillType.TACKLE)),
    escape: escapes(board, grid, player),
  };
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
  return {
    ballKey: looseBallKey(board),
    otherBalls: otherBallKeys(board),
    rush: { target: rush, chance: d6(rush) },
    landing: landingFor(board, player, securing),
    dodgeTargets: targets,
    dodgeChances: targets.map((target) => d6(target)),
    ...leavingSquares(board, grid, player),
    ...enteringSquares(board, grid),
    jumps: jumpEdges(board, player),
    takeoff: takeoffSquares(board, player),
    rerolls: rerollsFor({
      player,
      teamReroll: false,
      available: (skill) =>
        board.gs.getRerollArbiter().skillRerollAvailable(player, skill),
    }),
  };
}
