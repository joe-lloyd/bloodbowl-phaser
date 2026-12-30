export interface BlockPair {
  attackerId: string;
  defenderId: string;
}

interface Square {
  x: number;
  y: number;
}

export function withPushSquare(pair: Square[]): Square[] {
  const [attacker, defender] = pair;
  if (!attacker || !defender) return pair;
  return [...pair, { x: 2 * defender.x - attacker.x, y: 2 * defender.y - attacker.y }];
}
