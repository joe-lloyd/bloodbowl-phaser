import { redrawPausedPitch } from "../game/presentation/renderOnChange";
import Phaser from "phaser";
import { type AllEvents, GameEventNames } from "../types/events";
import type { GameScene } from "./GameScene";
import { watchDiceFlight } from "../game/presentation/diceFlight";
import { pitchSpeed, setPitchSpeed } from "../game/presentation/pitchSpeed";
import { DiceWatch } from "../game/presentation/diceWatch";
import { stopDuration } from "../game/presentation/pauseLab";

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

function pauseWithKeysHeld({ sys, input }: GameScene): void {
  const held = (input.keyboard?.keys ?? []).filter((key) => key.isDown);
  sys.pause();
  for (const key of held) key.isDown = true;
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

function slowToStop(scene: GameScene, signal: AbortSignal): Promise<void> {
  const duration = stopDuration(scene.sys.settings.key);
  return new Promise((resolve) => {
    const start = performance.now();
    let frame = 0;
    const finish = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      signal.removeEventListener("abort", finish);
      if (!signal.aborted && scene.sys.isActive()) {
        setPitchSpeed(0);
        pauseWithKeysHeld(scene);
      }
      resolve();
    };
    const timer = setTimeout(finish, duration);
    if (!duration || pitchSpeed() < 1) {
      finish();
      return;
    }
    signal.addEventListener("abort", finish);
    const tick = () => {
      const elapsed = performance.now() - start;
      setPitchSpeed(Math.max(0.001, 1 - elapsed / duration));
      frame = requestAnimationFrame(tick);
    };
    tick();
  });
}

function pitchPause(scene: GameScene) {
  let stopping: { controller: AbortController; ready: Promise<void> } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const resume = () => {
    if (!stopping) return;
    stopping.controller.abort();
    stopping = undefined;
    setPitchSpeed(1);
    scene.tweens.getDelta(true);
    if (scene.sys.isPaused()) scene.sys.resume();
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    clearTimeout(timer);
    stopping?.controller.abort();
  });
  return {
    stop() {
      clearTimeout(timer);
      if (!stopping && scene.sys.isActive()) {
        const controller = new AbortController();
        stopping = { controller, ready: slowToStop(scene, controller.signal) };
      }
      return stopping?.ready;
    },
    release(delay: number) {
      clearTimeout(timer);
      timer = setTimeout(resume, delay);
    },
  };
}

type Choice = AllEvents[typeof GameEventNames.DecisionResolved]["type"] | "preview" | "confirm";

function bindChoices(scene: GameScene, hold: (choice: Choice) => void, answered: (choice: Choice) => void) {
  const clearBlock = () => {
    answered("preview");
    answered("block-dice");
    answered("push-direction");
    answered("follow-up");
  };
  scene.subscribe(GameEventNames.DecisionRequested, ({ type }) => { hold(type); });
  scene.subscribe(GameEventNames.DecisionResolved, ({ type }) => { answered(type); });
  scene.subscribe(GameEventNames.UI_RequestConfirmation, () => { hold("confirm"); });
  scene.subscribe(GameEventNames.UI_ConfirmationResult, () => { answered("confirm"); });
  scene.subscribe(GameEventNames.UI_BlockDialog, () => { hold("preview"); });
  scene.subscribe(GameEventNames.UI_RollBlockDice, () => { answered("preview"); });
  scene.subscribe(GameEventNames.BlockDiceRolled, () => {
    hold("block-dice");
    answered("preview");
  });
  scene.subscribe(GameEventNames.UI_SelectPushDirection, () => { hold("push-direction"); });
  scene.subscribe(GameEventNames.UI_FollowUpPrompt, () => { hold("follow-up"); });
  scene.subscribe(GameEventNames.UI_BlockRollCancelled, clearBlock);
  scene.subscribe(GameEventNames.TurnEnded, clearBlock);
  scene.subscribe(GameEventNames.NetworkCommandRejected, ({ commandType }) => {
    if (commandType === "block" || commandType === "multiple-block") clearBlock();
  });
}

export function subscribeFreezeTime(scene: GameScene): void {
  mapPausedInput(scene);
  pitchClock(scene);
  const pause = pitchPause(scene);
  const choices = new Set<Choice>();
  const dice = DiceWatch.shared(scene.eventBus);
  let inFlight = false;
  const hold = (choice: Choice) => {
    choices.add(choice);
    if (!dice.inAir() || inFlight) void pause.stop();
    redrawPausedPitch(scene.game);
  };
  const answered = (choice: Choice) => {
    if (!choices.delete(choice) || choices.size > 0 || inFlight) return;
    pause.release(choice === "reroll" ? THAW_AFTER_LANDING_MS : 0);
  };
  bindChoices(scene, hold, answered);
  const stop = watchDiceFlight((flying) => {
    inFlight = flying;
    if (!flying && choices.size === 0) pause.release(THAW_AFTER_LANDING_MS);
    return flying ? pause.stop() : undefined;
  });
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);
}
