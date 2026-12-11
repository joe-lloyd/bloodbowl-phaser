import { type Square, distance, key, pitchHeight, pitchWidth } from "./board";
import { type Chance } from "./chance";
import { type Side, legOdds, markReach, moverOf } from "./deepMoves";

export interface Reachers {
  open: (s: Square) => Chance;
  standing: (s: Square, down: Chance) => Chance;
}

interface Spread {
  cells: Float64Array;
  index: number;
  from: Square;
  odds: (squares: number) => Chance;
}

function spread({ cells, index, from, odds }: Spread, rivals: number): void {
  for (let cell = 0; cell < pitchWidth() * pitchHeight(); cell++) {
    const x = cell % pitchWidth();
    const y = Math.floor(cell / pitchWidth());
    const far = Math.max(Math.abs(x - from.x), Math.abs(y - from.y));
    if (far > 0) cells[cell * rivals + index] = odds(far - 1);
  }
}

function reachGrid(side: Side): Float64Array {
  const rivals = side.rivals.length;
  const cells = new Float64Array(pitchWidth() * pitchHeight() * rivals);
  if (side.timing === "now") return cells;
  for (const [index, o] of side.rivals.entries()) {
    const reach = markReach(side.board, o);
    if (reach < 0) continue;
    const m = moverOf(side.board, o);
    const lost = m.ma + m.rushes - reach;
    const odds = (squares: number) =>
      legOdds(m, { squares: squares + lost, dodges: 0 });
    spread({ cells, index, from: o.gridPosition, odds }, rivals);
  }
  return cells;
}

export function reachersOf(side: Side): Reachers {
  const rivals = side.rivals.length;
  const cells = reachGrid(side);
  const spared = (s: Square, hit: Chance) => {
    let chance = 1;
    for (const [i, o] of side.rivals.entries()) {
      const comes = distance(o.gridPosition, s) === 1 ? 1 : side.mark;
      chance *= 1 - comes * hit * (cells[key(s) * rivals + i] ?? 0);
    }
    return chance;
  };
  return {
    open: (s) => spared(s, 1),
    standing: (s, down) => spared(s, down),
  };
}
