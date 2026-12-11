import { type Square, distance } from "./board";
import { type Chance } from "./chance";
import { type Mover, type Side, legOdds, moverOf, riseCost } from "./deepMoves";

export interface Reachers {
  open: (s: Square) => Chance;
  standing: (s: Square, down: Chance) => Chance;
}

interface Rival {
  at: Square;
  lost: number;
  mover: Mover;
}

function rivalsOf(side: Side): Rival[] {
  const out: Rival[] = [];
  if (side.timing === "now") return out;
  for (const o of side.rivals) {
    const lost = riseCost(o);
    if (lost !== null)
      out.push({ at: o.gridPosition, lost, mover: moverOf(side.board, o) });
  }
  return out;
}

export function reachersOf(side: Side): Reachers {
  let rivals: Rival[] | null = null;
  const spared = (s: Square, hit: Chance) => {
    rivals ??= rivalsOf(side);
    let chance = 1;
    for (const { at, lost, mover } of rivals) {
      const far = distance(at, s);
      if (far === 0) continue;
      const comes = far === 1 ? 1 : side.mark;
      const reach = legOdds(mover, { squares: far - 1 + lost, dodges: 0 });
      chance *= 1 - comes * hit * reach;
    }
    return chance;
  };
  const known = new Map<number, Chance>();
  const memo = (s: Square, hit: Chance) => {
    const id = (s.y * 64 + s.x) * 8 + Math.round(hit * 6);
    let chance = known.get(id);
    if (chance === undefined) known.set(id, (chance = spared(s, hit)));
    return chance;
  };
  return {
    open: (s) => memo(s, 1),
    standing: (s, down) => memo(s, down),
  };
}
