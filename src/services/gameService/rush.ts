import { activeRules } from "@/game/variants/activeMatch";
import { steadyFootingSaves } from "@/game/rules/steadyFooting";
import { foldTrigger, withRerollOffer } from "@/game/skills";
import { rushRollModifier } from "@/game/rules/rollPreview";
import { rushModifier } from "@/game/inducements/matchInducements";
import type { RushDeclaredContext } from "@/game/skills/SkillRule";
import type { Player } from "@/types/Player";
import { GameEventNames } from "@/types/events";
import type { GameParts } from "./parts";

interface RushAttempt {
  attacker: Player;
  rush: number;
  teamId?: string;
}

async function announceRush(
  parts: GameParts,
  attacker: Player,
  rush: number
): Promise<void> {
  const ctx: RushDeclaredContext = {
    player: attacker,
    rush,
    modifiers: rushModifier(parts.state, attacker),
    triggers: [],
  };
  await foldTrigger("onRushDeclared", [attacker], ctx);
  for (const t of ctx.triggers) {
    parts.eventBus.emit(GameEventNames.SkillTriggered, t);
  }
}

export async function rushSucceeds(
  parts: GameParts,
  { attacker, rush, ...request }: RushAttempt
): Promise<boolean> {
  await announceRush(parts, attacker, rush);
  const check = await withRerollOffer(
    { gameService: parts.game, eventBus: parts.eventBus },
    attacker,
    "rush",
    () =>
      parts.diceController.rollSkillCheck({
        reason: "Rush",
        target: activeRules().rushTarget,
        modifier: rushRollModifier(parts.state, attacker),
        playerName: attacker.playerName,
        ...request,
      })
  );
  return (
    check.success ||
    (await steadyFootingSaves(
      attacker,
      parts.diceController,
      parts.eventBus,
      parts.game
    ))
  );
}
