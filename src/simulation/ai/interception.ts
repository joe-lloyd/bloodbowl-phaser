import { interceptTarget } from "../../game/rules/rollPreview";
import { SkillType, hasSkill } from "../../types/Skills";
import type { Context } from "./activationContext";
import type { FieldPlayer, Square } from "./board";
import { d6 } from "./chance";

export function notIntercepted(
  { board }: Context,
  thrower: FieldPlayer,
  target: Square
): number {
  const { gs, theirs } = board;
  const eligible = gs.getPassController().checkInterceptions({
    from: thrower.gridPosition,
    target,
    opponents: theirs,
    isAccurate: true,
  });
  if (eligible.length === 0) return 1;
  const clouds = hasSkill(thrower.skills, SkillType.CLOUD_BURSTER);
  const best = new Map<string, number>();
  for (const { playerId, modifier } of eligible) {
    const player = theirs.find((p) => p.id === playerId);
    if (
      !player ||
      (clouds && !hasSkill(player.skills, SkillType.VERY_LONG_LEGS))
    )
      continue;
    const markers = board.everyone
      .filter((p) => p.teamId !== player.teamId)
      .map((p) => (p.id === thrower.id ? thrower : p));
    const chance = d6(
      interceptTarget(player, modifier, markers, gs.getState())
    );
    best.set(player.teamId, Math.max(best.get(player.teamId) ?? 0, chance));
  }
  let through = 1;
  for (const risk of best.values()) through *= 1 - risk;
  return through;
}
