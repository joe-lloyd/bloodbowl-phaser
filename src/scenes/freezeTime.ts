import { redrawPausedPitch } from "../game/presentation/renderOnChange";
import Phaser from "phaser";
import { GameEventNames } from "../types/events";
import type { GameScene } from "./GameScene";
import { watchDiceFlight } from "../game/presentation/diceFlight";
import { pitchSpeed, setPitchSpeed } from "../game/presentation/pitchSpeed";
import { labSettings } from "../game/presentation/pauseLab";

const THAW_AFTER_LANDING_MS = 450;

function mapPausedInput({ cameras, sys, events }: GameScene): void {
  const camera = cameras.main;
  const worldPoint = camera.getWorldPoint.bind(camera);
  camera.getWorldPoint = (x, y, output) => {
    const point = worldPoint(x, y, output);
    const view = camera.worldView;
    if (sys.isPaused() && view.width && view.height) {
      point.x = view.x + (x - camera.x) * view.width / camera.width;
      point.y = view.y + (y - camera.y) * view.height / camera.height;
    }
    return point;
  };
  events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    camera.getWorldPoint = worldPoint;
  });
}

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

function bindBlockChoices(scene: GameScene, hold: (choice: "die" | "square") => void, finish: () => void): void {
  scene.subscribe(GameEventNames.BlockDiceRolled, () => { hold("die"); });
  scene.subscribe(GameEventNames.UI_SelectPushDirection, () => {
    hold("square");
    redrawPausedPitch(scene.game);
  });
  scene.subscribe(GameEventNames.UI_BlockRollCancelled, finish);
  scene.subscribe(GameEventNames.TurnEnded, finish);
  scene.subscribe(GameEventNames.NetworkCommandRejected, ({ commandType }) => {
    if (commandType === "block" || commandType === "multiple-block") finish();
  });
}

export function subscribeFreezeTime(scene: GameScene): void {
  mapPausedInput(scene);
  pitchClock(scene);
  let frozen = false;
  let reroll = false;
  let choosingBlock = false;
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
  const finishBlockChoice = () => {
    if (!choosingBlock) return;
    choosingBlock = false;
    if (!inFlight && !reroll) thawTimer = setTimeout(thaw, 0);
  };
  bindBlockChoices(scene, (choice) => {
    if (choice === "square" && !frozen && scene.sys.isActive()) {
      frozen = true;
      setPitchSpeed(0);
      scene.sys.pause();
    }
    choosingBlock = true;
    clearTimeout(thawTimer);
  }, finishBlockChoice);
  scene.subscribe(GameEventNames.DecisionRequested, ({ type }) => {
    if (type !== "reroll") return;
    reroll = true;
    if (!inFlight) clearTimeout(thawTimer);
  });
  scene.subscribe(GameEventNames.DecisionResolved, ({ type }) => {
    if (type === "block-dice" || type === "push-direction") finishBlockChoice();
    if (type !== "reroll") return;
    reroll = false;
    if (frozen && !inFlight && !choosingBlock) thawTimer = setTimeout(thaw, THAW_AFTER_LANDING_MS);
  });
  const stop = watchDiceFlight((flying) => {
    inFlight = flying;
    clearTimeout(thawTimer);
    if (!flying) {
      if (!reroll && !choosingBlock) thawTimer = setTimeout(thaw, THAW_AFTER_LANDING_MS);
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
