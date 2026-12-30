import { type IEventBus } from "../../services/EventBus";
import { GameEventNames } from "../../types/events";

export class FollowUpAnswer {
  private waiting: (() => void)[] = [];
  private readonly release = () => {
    const waiting = this.waiting;
    this.waiting = [];
    for (const done of waiting) done();
  };

  constructor(bus: Pick<IEventBus, "on">) {
    bus.on(GameEventNames.DecisionResolved, ({ type }) => {
      if (type === "follow-up") this.release();
    });
    bus.on(GameEventNames.PlayerMoved, ({ awaitsFollowUp }) => {
      if (!awaitsFollowUp) this.release();
    });
    bus.on(GameEventNames.GameStateRestored, this.release);
  }

  playsAfter(push: { awaitsFollowUp?: true }): Promise<void> {
    if (!push.awaitsFollowUp) return Promise.resolve();
    return new Promise((resolve) => {
      this.waiting.push(resolve);
    });
  }
}
