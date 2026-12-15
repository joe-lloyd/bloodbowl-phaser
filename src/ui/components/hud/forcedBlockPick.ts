import { type RefObject, useEffect } from "react";
import { FORCED_CHOICE_MS } from "../../../game/presentation/forcedChoice";
import { getActiveOnlineMatch } from "../../../network/OnlineMatch";
import type { BlockRollData } from "../../../services/BlockResolutionService";

const canReroll = (roll: BlockRollData): boolean =>
  roll.choiceStage === "attacker-reroll" ||
  [
    roll.teamRerollAvailable,
    roll.proAvailable,
    roll.brawlerAvailable,
    roll.veteranRerollAvailable,
  ].includes(true);

export function forcedBlockPick(roll: BlockRollData): number | null {
  const [first, ...others] = roll.results;
  if (!first || canReroll(roll)) return null;
  return others.every((result) => result.type === first.type) ? 0 : null;
}

export function useForcedBlockPick(
  roll: BlockRollData | null,
  pick: RefObject<((index: number) => void) | null>
): number | null {
  const mine = getActiveOnlineMatch()?.mayAct() !== false;
  const forced = roll && mine ? forcedBlockPick(roll) : null;
  useEffect(() => {
    if (forced === null) return;
    const timer = setTimeout(() => {
      pick.current?.(forced);
    }, FORCED_CHOICE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [forced, roll, pick]);
  return forced;
}
