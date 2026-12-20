import Phaser from "phaser";
import { GameEventNames } from "../types/events";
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
  let reroll = false;
  let inFlight = false;
  let thawTimer: ReturnType<typeof setTimeout> | undefined;
  const thaw = () => {
    clearTimeout(thawTimer);
    if (frozen && scene.sys.isPaused()) scene.sys.resume();
    frozen = false;
  };
  scene.subscribe(GameEventNames.DecisionRequested, ({ type }) => {
    if (type === "reroll") reroll = true;
  });
  scene.subscribe(GameEventNames.DecisionResolved, ({ type }) => {
    if (type !== "reroll") return;
    reroll = false;
    if (frozen && !inFlight) thawTimer = setTimeout(thaw, THAW_AFTER_LANDING_MS);
  });
  const stop = watchDiceFlight((flying) => {
    inFlight = flying;
    clearTimeout(thawTimer);
    if (!flying) {
      if (!reroll) thawTimer = setTimeout(thaw, THAW_AFTER_LANDING_MS);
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
