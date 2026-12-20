import Phaser from "phaser";
import { GameEventNames } from "../types/events";
import type { GameScene } from "./GameScene";
import { watchDiceFlight } from "../game/presentation/diceFlight";
import { pitchSpeed, setPitchSpeed } from "../game/presentation/pitchSpeed";
import { labSettings } from "../game/presentation/pauseLab";

const THAW_AFTER_LANDING_MS = 450;

function pitchClock({ sys, tweens, events }: GameScene): void {
  const canInput = sys.canInput.bind(sys);
  const step = sys.step.bind(sys);
  let clock: number | undefined;
  sys.canInput = () => canInput() || sys.isPaused();
  sys.step = (time, delta) => {
    const scale = pitchSpeed();
    clock = (clock ?? time - delta) + delta * scale;
    tweens.timeScale = scale;
    step(clock, delta * scale);
  };
  events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    sys.step = step;
    sys.canInput = canInput;
    tweens.timeScale = 1;
    setPitchSpeed(1);
  });
}

function slowToStop(scene: GameScene, duration: number): Promise<void> {
  return new Promise((resolve) => {
    const start = performance.now();
    let frame = 0;
    const finish = () => {
      cancelAnimationFrame(frame);
      if (scene.sys.isActive()) {
        setPitchSpeed(0);
        scene.sys.pause();
      }
      resolve();
    };
    if (!duration || pitchSpeed() < 1) {
      finish();
      return;
    }
    const timer = setTimeout(finish, duration);
    const tick = () => {
      if (!scene.sys.isActive()) {
        clearTimeout(timer);
        resolve();
        return;
      }
      const elapsed = performance.now() - start;
      setPitchSpeed(Math.max(0.001, 1 - elapsed / duration));
      frame = requestAnimationFrame(tick);
    };
    tick();
  });
}

export function subscribeFreezeTime(scene: GameScene): void {
  pitchClock(scene);
  let frozen = false;
  let reroll = false;
  let inFlight = false;
  let thawTimer: ReturnType<typeof setTimeout> | undefined;
  const thaw = () => {
    clearTimeout(thawTimer);
    if (!frozen) return;
    frozen = false;
    setPitchSpeed(1);
    scene.tweens.getDelta(true);
    if (scene.sys.isPaused()) scene.sys.resume();
  };
  scene.subscribe(GameEventNames.DecisionRequested, ({ type }) => {
    if (type !== "reroll") return;
    reroll = true;
    if (!inFlight) clearTimeout(thawTimer);
  });
  scene.subscribe(GameEventNames.DecisionResolved, ({ type }) => {
    if (type === "block-dice" && !inFlight) thaw();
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
    if (frozen || !scene.sys.isActive()) return;
    frozen = true;
    const lab = scene.sys.settings.key === "SandboxScene" && labSettings();
    return slowToStop(scene, lab ? lab.duration : 0);
  });
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    stop();
    clearTimeout(thawTimer);
  });
}
