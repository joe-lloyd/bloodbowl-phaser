import { DIE_LANDING_TIMEOUT_MS } from "./diceWatch";

type Listener = (flying: boolean) => void;

const listeners = new Set<Listener>();
const flight = { up: 0 };

function tell(): void {
  for (const listener of listeners) listener(flight.up > 0);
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
