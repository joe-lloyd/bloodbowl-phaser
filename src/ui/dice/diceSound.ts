import type { DieImpact } from "./dicePhysics";
import { clacks } from "../sound/catalog";
import { appSound } from "../sound/SoundManager";

export function clack({ die, strength }: DieImpact, count: number) {
  const position = count === 1 ? 0 : (2 * die) / (count - 1) - 1;
  const url = clacks[Math.floor(Math.random() * clacks.length)] ?? clacks[0];
  appSound.playSample(url, {
    level: (0.91 * strength ** 0.8) / Math.sqrt(count),
    pan: position * 0.46,
    rate: 0.96 + position * 0.115 + Math.random() * 0.075,
  });
}
