import { type GameState } from "../../types/GameState";
import { type Player, PositionKeyWord, TraitKeyWord } from "../../types/Player";
import { chebyshev } from "./chebyshev";

export function isThrallLineman(player: Player): boolean {
  return (
    player.keywords.includes(TraitKeyWord.THRALL) &&
    player.keywords.includes(PositionKeyWord.LINEMAN)
  );
}

export function adjacentThralls(
  vampire: Player,
  teammates: readonly Player[]
): Player[] {
  const from = vampire.gridPosition;
  if (!from) return [];
  const near: { mate: Player; at: { x: number; y: number } }[] = [];
  for (const mate of teammates) {
    const at = mate.gridPosition;
    if (mate.id === vampire.id || !isThrallLineman(mate) || !at) continue;
    if (chebyshev(at, from) === 1) near.push({ mate, at });
  }
  return near
    .sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x)
    .map(({ mate }) => mate);
}

export function hungryWithNoThrall(
  state: GameState,
  vampire: Player,
  teammates: readonly Player[]
): boolean {
  const active = state.activePlayer;
  return (
    active?.id === vampire.id &&
    active.bloodlustUnsated === true &&
    adjacentThralls(vampire, teammates).length === 0
  );
}
