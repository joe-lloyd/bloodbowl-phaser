import { type Square, distance, key, pitchHeight, pitchWidth } from "./board";
import { type Chance } from "./chance";
import { type Side, legOdds, moverOf, riseCost } from "./deepMoves";

export interface Reachers {
  open: (s: Square) => Chance;
  standing: (s: Square, down: Chance) => Chance;
}

interface Spread {
  cells: Float64Array;
  index: number;
  from: Square;
  reach: number;
  odds: (squares: number) => Chance;
}

function spread({ cells, index, from, reach, odds }: Spread, rivals: number) {
  const width = pitchWidth();
  const top = Math.min(pitchHeight() - 1, from.y + reach + 1);
  const right = Math.min(width - 1, from.x + reach + 1);
  for (let y = Math.max(0, from.y - reach - 1); y <= top; y++)
    for (let x = Math.max(0, from.x - reach - 1); x <= right; x++) {
      const far = Math.max(Math.abs(x - from.x), Math.abs(y - from.y));
      if (far > 0) cells[(y * width + x) * rivals + index] = odds(far - 1);
    }
}

function reachGrid(side: Side): Float64Array {
  const rivals = side.rivals.length;
  const cells = new Float64Array(pitchWidth() * pitchHeight() * rivals);
  if (side.timing === "now") return cells;
  for (const [index, o] of side.rivals.entries()) {
    const lost = riseCost(o);
    if (lost === null) continue;
    const m = moverOf(side.board, o);
    const reach = m.ma + m.rushes - lost;
    const odds = (squares: number) =>
      legOdds(m, { squares: squares + lost, dodges: 0 });
    spread({ cells, index, from: o.gridPosition, reach, odds }, rivals);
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
  const known = new Map<number, Chance>();
  const memo = (s: Square, hit: Chance) => {
    const id = key(s) * 8 + Math.round(hit * 6);
    let chance = known.get(id);
    if (chance === undefined) known.set(id, (chance = spared(s, hit)));
    return chance;
  };
  return {
    open: (s) => memo(s, 1),
    standing: (s, down) => memo(s, down),
  };
}
