import type { PlayerStats } from "../../../types/Player";

export const STAT_LABELS = ["MA", "ST", "AG", "PA", "AV"];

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
