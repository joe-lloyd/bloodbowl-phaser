import type { GameScene } from "./GameScene";
import { GameEventNames } from "../types/events";
import { freezesTime } from "../game/presentation/walkRolls";

const THAW_AFTER_LANDING_MS = 250;
const LONGEST_FREEZE_MS = 5000;

export function subscribeFreezeTime(scene: GameScene): void {
  let frozenSeq: number | null = null;
  let thawTimer: ReturnType<typeof setTimeout> | undefined;
  const thaw = () => {
    clearTimeout(thawTimer);
    if (frozenSeq === null) return;
    frozenSeq = null;
    if (scene.sys.isPaused()) scene.sys.resume();
  };
  scene.subscribe(GameEventNames.UI_DiceThrow, ({ seq, rollType, stage }) => {
    if (!freezesTime(rollType)) return;
    if (stage === "thrown") {
      frozenSeq = seq;
      if (scene.sys.isActive()) scene.sys.pause();
      clearTimeout(thawTimer);
      thawTimer = setTimeout(thaw, LONGEST_FREEZE_MS);
      return;
    }
    if (seq !== frozenSeq) return;
    clearTimeout(thawTimer);
    thawTimer = setTimeout(thaw, stage === "landed" ? THAW_AFTER_LANDING_MS : 0);
  });
}
