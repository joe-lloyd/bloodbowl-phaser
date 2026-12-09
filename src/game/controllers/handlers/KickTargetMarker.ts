import type { IEventBus } from "../../../services/EventBus";
import { DiceWatch } from "../../presentation/diceWatch";
import type { KickoffScene } from "./scenePorts";

export class KickTargetMarker {
  private latest = 0;
  private readonly scene: Pick<KickoffScene, "pitch">;
  private readonly eventBus: IEventBus;

  constructor(
    scene: Pick<KickoffScene, "pitch">,
    eventBus: IEventBus
  ) {
    this.scene = scene;
    this.eventBus = eventBus;
  }

  showOnceRolled(square: { x: number; y: number }): void {
    this.clear();
    const request = this.latest;
    queueMicrotask(() => {
      void DiceWatch.shared(this.eventBus)
        .landed()
        .then(() => {
          if (request !== this.latest) return;
          this.scene.pitch.markBallLanding(square);
        });
    });
  }

  clear(): void {
    this.latest++;
    this.scene.pitch.clearBallLanding();
  }

  land(): void {
    this.latest++;
    this.scene.pitch.clearBallLanding(true);
  }
}
