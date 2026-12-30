import { asEventData, type RustHost } from "../boundary/rustHost";
import { EventBus, type GameEventMap } from "../services/EventBus";
import { GameEventNames } from "../types/events";
import { hostText } from "./hostText";

const SHOWN_BY_THE_HOST = new Set<keyof GameEventMap>([
  GameEventNames.UI_PresentMoment,
]);

export class HostEventBus extends EventBus {
  private host: RustHost | null = null;
  private known: ReadonlySet<string> = new Set();

  connect(host: RustHost, known: readonly string[]): void {
    this.host = host;
    this.known = new Set(known);
  }

  disconnect(): void {
    this.host = null;
  }

  override emit<Event extends keyof GameEventMap>(
    event: Event,
    data: GameEventMap[Event]
  ): void {
    if (SHOWN_BY_THE_HOST.has(event)) return;
    super.emit(event, data);
    if (this.known.has(event)) this.host?.send(event, hostText(data));
  }

  tell(event: keyof GameEventMap, data: unknown): void {
    super.emit(event, asEventData(event, data));
  }
}
