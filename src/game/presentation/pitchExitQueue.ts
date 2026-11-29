import type { IEventBus } from "../../services/EventBus";
import { rootEventBus } from "../../services/scopedEventBus";

type Departure = (delayMs: number) => void;

const STAGGER_MS = 180;
const heldDepartures = new WeakMap<IEventBus, Departure[]>();

export function holdPitchExits(eventBus: IEventBus): () => void {
  const root = rootEventBus(eventBus);
  const departures: Departure[] = [];
  heldDepartures.set(root, departures);
  return () => {
    if (heldDepartures.get(root) !== departures) return;
    heldDepartures.delete(root);
    for (const [index, depart] of departures.entries()) {
      depart(index * STAGGER_MS);
    }
  };
}

export function departPitch(
  eventBus: IEventBus | undefined,
  depart: Departure
): void {
  const held = eventBus && heldDepartures.get(rootEventBus(eventBus));
  if (held) held.push(depart);
  else depart(0);
}
