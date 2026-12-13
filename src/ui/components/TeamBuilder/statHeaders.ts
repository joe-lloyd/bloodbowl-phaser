import type { PlayerStats } from "../../../types/Player";

export const STAT_LABELS = ["MA", "ST", "AG", "PA", "AV"];

const STAT_KEYS: (keyof PlayerStats)[] = ["MA", "ST", "AG", "PA", "AV"];

const LOWER_IS_BETTER = new Set<keyof PlayerStats>(["AG", "PA"]);

export const STAT_HEADERS = STAT_LABELS.map((label) => ({
  label,
  className: "num",
}));

export function statValues(stats: PlayerStats): (number | string)[] {
  return [
    stats.MA,
    stats.ST,
    `${String(stats.AG)}+`,
    stats.PA > 0 ? `${String(stats.PA)}+` : "-",
    `${String(stats.AV)}+`,
  ];
}

export type StatShift = "better" | "worse" | "same";

export function statShifts(stats: PlayerStats, base: PlayerStats): StatShift[] {
  return STAT_KEYS.map((key) => {
    const gain = LOWER_IS_BETTER.has(key) ? base[key] - stats[key] : stats[key] - base[key];
    if (gain === 0 || stats[key] === 0 || base[key] === 0) return "same";
    return gain > 0 ? "better" : "worse";
  });
}
