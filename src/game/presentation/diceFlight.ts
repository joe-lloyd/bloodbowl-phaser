import { DIE_LANDING_TIMEOUT_MS } from "./diceWatch";

type Listener = (flying: boolean) => void | Promise<void>;

const listeners = new Set<Listener>();
const flight = { up: 0, ready: Promise.resolve() };

export function pitchStopped(): Promise<void> {
  return flight.ready;
}

function tell(): void {
  const pauses = Array.from(listeners, (listener) => Promise.resolve(listener(flight.up > 0)));
  flight.ready = Promise.all(pauses).then(() => undefined);
}

export function diceTakeOff(): () => void {
  let down = false;
  const land = () => {
    if (down) return;
    down = true;
    clearTimeout(timer);
    flight.up--;
    if (flight.up === 0) tell();
  };
  const timer = setTimeout(land, DIE_LANDING_TIMEOUT_MS);
  flight.up++;
  if (flight.up === 1) tell();
  return land;
}

export function watchDiceFlight(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
