import type { TeamColors } from "../../../types/Team";

export type ColorSlot = keyof TeamColors;

export const STARTING_COLORS: TeamColors = { primary: 0x8e1b1b, secondary: 0xffffff };

export const TEAM_PALETTE: readonly (readonly [number, string])[] = [
  [0x8e1b1b, "Blood red"],
  [0x7a3410, "Rust"],
  [0x8a6a1e, "Old gold"],
  [0x556b2f, "Olive"],
  [0x1f4d2a, "Forest"],
  [0x0f4a46, "Deep teal"],
  [0x0d4a6b, "Petrol"],
  [0x1e3a5f, "Navy"],
  [0x2c2466, "Indigo"],
  [0x3e1f5c, "Royal purple"],
  [0x6a1040, "Wine"],
  [0x2a1f1a, "Dark brown"],
  [0xb32020, "Red"],
  [0xd2601a, "Orange"],
  [0xd6b25e, "Gold"],
  [0x8db33a, "Lime"],
  [0x2f8a3e, "Green"],
  [0x1d8a80, "Teal"],
  [0x2a8fc4, "Sky blue"],
  [0x2b5fa8, "Royal blue"],
  [0x4a42b0, "Violet"],
  [0x7d3c98, "Purple"],
  [0xc2185b, "Magenta"],
  [0x6b4226, "Brown"],
  [0xe86a5a, "Coral"],
  [0xf5a04a, "Amber"],
  [0xf2d46b, "Yellow"],
  [0xc5e27a, "Pale lime"],
  [0x7fcf8a, "Mint green"],
  [0x65e8c1, "Aqua"],
  [0x8fd3f5, "Ice blue"],
  [0x8fb4ea, "Cornflower"],
  [0xa9a2f0, "Lavender"],
  [0xc39be0, "Lilac"],
  [0xf29ac0, "Pink"],
  [0xc9a27e, "Tan"],
  [0xffffff, "White"],
  [0xe8ddc4, "Bone"],
  [0xb0b4b8, "Silver"],
  [0x6b5e54, "Taupe"],
  [0x3a3f45, "Charcoal"],
  [0x000000, "Black"],
];

export function paintSlot(colors: TeamColors, slot: ColorSlot, color: number): TeamColors {
  if (slot === "primary") {
    return color === colors.secondary ? { primary: color, secondary: colors.primary } : { ...colors, primary: color };
  }
  return color === colors.primary ? { primary: colors.secondary, secondary: color } : { ...colors, secondary: color };
}

export function offPalette(color: number): boolean {
  return TEAM_PALETTE.every(([entry]) => entry !== color);
}
