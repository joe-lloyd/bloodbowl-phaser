export const requiredRoll = (target: number, modifier = 0): number =>
  Math.min(6, Math.max(2, target - modifier));

export type AccuracyRoll = "pass" | "throw";

export const fumbles = (
  roll: number,
  modifier: number,
  kind: AccuracyRoll
): boolean =>
  roll === 1 || (roll !== 6 && roll + modifier < (kind === "pass" ? 1 : 2));

export const rollLabel = (name: string, target: number): string =>
  `${name}: ${String(target)}+`;
