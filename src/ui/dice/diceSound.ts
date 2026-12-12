import type { DieImpact } from "./dicePhysics";
import { clacks } from "../sound/catalog";
import { appSound } from "../sound/SoundManager";

export function clack({ die, strength }: DieImpact, count: number) {
  const position = count === 1 ? 0 : (2 * die) / (count - 1) - 1;
  const url = clacks[Math.floor(Math.random() * clacks.length)] ?? clacks[0];
  appSound.playSample(url, {
    level: 0.6 * strength,
    pan: position * 0.46,
    rate: 0.9 + Math.random() * 0.2,
  });
}
