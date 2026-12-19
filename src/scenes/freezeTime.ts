import Phaser from "phaser";
import type { GameScene } from "./GameScene";
import { watchDiceFlight } from "../game/presentation/diceFlight";

const THAW_AFTER_LANDING_MS = 250;
const LONGEST_FREEZE_MS = 8000;

function keepClickable({ sys }: GameScene): void {
  const canInput = sys.canInput.bind(sys);
  sys.canInput = () => canInput() || sys.isPaused();
}

export function subscribeFreezeTime(scene: GameScene): void {
  keepClickable(scene);
  let frozen = false;
  let thawTimer: ReturnType<typeof setTimeout> | undefined;
  const thaw = () => {
    clearTimeout(thawTimer);
    if (frozen && scene.sys.isPaused()) scene.sys.resume();
    frozen = false;
  };
  const stop = watchDiceFlight((flying) => {
    clearTimeout(thawTimer);
    if (!flying) {
      thawTimer = setTimeout(thaw, THAW_AFTER_LANDING_MS);
      return;
    }
    if (scene.sys.isActive()) {
      scene.sys.pause();
      frozen = true;
    }
    thawTimer = setTimeout(thaw, LONGEST_FREEZE_MS);
  });
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    stop();
    clearTimeout(thawTimer);
  });
}
