import type { GameScene } from "./GameScene";
import { GameEventNames } from "../types/events";
import type { SkillOutcome } from "../types/gameEvents/match";
import { DiceWatch } from "../game/presentation/diceWatch";
import { floatSkillCallout, type CalloutMotion } from "../game/elements/skillCallout";
import { canvasPixelsPerScreenPixel, screenZoom } from "../game/presentation/screenPixels";

const MOTION: Record<SkillOutcome, CalloutMotion> = { passed: "punch", used: "punch", failed: "drop" };

export function subscribeSkillCallouts(scene: GameScene): void {
  const calloutsOn = new Map<string, number>();
  const callout = (playerId: string, skill: string, motion: CalloutMotion) => {
    void DiceWatch.shared(scene.eventBus).landed().then(async () => {
      const sprite = scene.playerSprites.get(playerId);
      if (!sprite?.active) return;
      const stacked = calloutsOn.get(playerId) ?? 0;
      calloutsOn.set(playerId, stacked + 1);
      const camera = scene.cameras.main;
      const spot = {
        head: { x: sprite.x, y: sprite.y + sprite.getHeadOffset() },
        feet: { x: sprite.x, y: sprite.y },
        zoom: screenZoom(scene),
        topEdge: camera.getWorldPoint(0, scene.cameraController.clearAreaNow().top * canvasPixelsPerScreenPixel(scene.scale)).y,
        stacked,
      };
      await floatSkillCallout(scene, spot, { skill, motion });
      calloutsOn.set(playerId, Math.max(0, (calloutsOn.get(playerId) ?? 1) - 1));
    });
  };
  scene.subscribe(GameEventNames.SkillTriggered, ({ playerId, skill, outcome }) => {
    if (outcome) callout(playerId, skill, MOTION[outcome]);
  });
  scene.subscribe(GameEventNames.ActivationRollPassed, ({ playerId, skill }) => {
    callout(playerId, skill, "punch");
  });
}
