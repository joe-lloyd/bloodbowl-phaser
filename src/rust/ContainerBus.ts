import { EventBus, type GameEventMap, type IEventBus } from "../services/EventBus";

export class ContainerBus implements IEventBus {
  private target: IEventBus = new EventBus();
  private readonly page: IEventBus;

  constructor(page: IEventBus) {
    this.page = page;
  }

  open(): void {
    this.target = this.page;
  }

  emit<Event extends keyof GameEventMap>(event: Event, data: GameEventMap[Event]): void {
    this.target.emit(event, data);
  }

  on<Event extends keyof GameEventMap>(
    event: Event,
    callback: (data: GameEventMap[Event]) => void
  ): void {
    this.target.on(event, callback);
  }

  off<Event extends keyof GameEventMap>(
    event: Event,
    callback: (data: GameEventMap[Event]) => void
  ): void {
    this.target.off(event, callback);
  }

  once<Event extends keyof GameEventMap>(
    event: Event,
    callback: (data: GameEventMap[Event]) => void
  ): void {
    this.target.once(event, callback);
  }

  removeAllListeners(event?: keyof GameEventMap): void {
    this.target.removeAllListeners(event);
  }

  listenerCount(event: keyof GameEventMap): number {
    return this.target.listenerCount(event);
  }
}
