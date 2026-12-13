export const EMBLEM_SHAPES = ["heater", "round", "kite", "crowned", "banner", "diamond", "hexagon", "square"] as const;
export type EmblemShape = (typeof EMBLEM_SHAPES)[number];

export const EMBLEM_PATTERNS = [
  "plain",
  "per-pale",
  "per-fess",
  "per-bend",
  "quarterly",
  "chevron",
  "chief",
  "pale",
  "fess",
  "bend",
  "cross",
  "saltire",
  "paly",
  "barry",
  "chequy",
  "bordure",
] as const;
export type EmblemPattern = (typeof EMBLEM_PATTERNS)[number];

export const EMBLEM_CHARGES = [
  "none",
  "letters",
  "skull",
  "ball",
  "star",
  "bolt",
  "crown",
  "axes",
  "swords",
  "hammer",
  "horns",
  "fangs",
  "claws",
  "flame",
  "moon",
  "sun",
  "eye",
  "helm",
  "tower",
  "dice",
  "bones",
  "trophy",
] as const;
export type EmblemCharge = (typeof EMBLEM_CHARGES)[number];

export const EMBLEM_SIZES = ["small", "medium", "large"] as const;
export type EmblemSize = (typeof EMBLEM_SIZES)[number];

export type EmblemInk = "primary" | "secondary" | number;

export interface TeamEmblem {
  shape: EmblemShape;
  pattern: EmblemPattern;
  charge: EmblemCharge;
  size: EmblemSize;
  letters: string;
  field: EmblemInk;
  division: EmblemInk;
  ink: EmblemInk;
  trim: EmblemInk;
}
