import { DIE_LANDING_TIMEOUT_MS } from "./diceWatch";

type Listener = (flying: boolean) => void;

const listeners = new Set<Listener>();
let flying = 0;

function tell(): void {
  for (const listener of listeners) listener(flying > 0);
}

export function diceTakeOff(): () => void {
  let down = false;
  const land = () => {
    if (down) return;
    down = true;
    clearTimeout(timer);
    flying--;
    if (flying === 0) tell();
  };
  const timer = setTimeout(land, DIE_LANDING_TIMEOUT_MS);
  flying++;
  if (flying === 1) tell();
  return land;
}

export function watchDiceFlight(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
