import { clacks } from "../sound/catalog";
import { appSound } from "../sound/SoundManager";

export function clack(strength: number) {
  const url = clacks[Math.floor(Math.random() * clacks.length)] ?? clacks[0];
  appSound.playSample(url, undefined, 0.65 * strength);
}
