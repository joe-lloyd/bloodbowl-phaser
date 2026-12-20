const listeners = new Set<() => void>();
const clock = { speed: 1 };

export const pitchSpeed = () => clock.speed;

export function setPitchSpeed(next: number): void {
  if (clock.speed === next) return;
  clock.speed = next;
  for (const listener of listeners) listener();
}

export function watchPitchSpeed(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
