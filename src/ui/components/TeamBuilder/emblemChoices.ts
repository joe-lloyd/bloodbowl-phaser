import { EMBLEM_CHARGES, EMBLEM_PATTERNS, EMBLEM_SHAPES, type EmblemInk, type TeamEmblem } from "../../../types/Emblem";
import { crestInitials } from "../common/crestInitials";

export type InkSlot = "field" | "division" | "ink" | "trim";

const PICTURES = EMBLEM_CHARGES.filter((charge) => charge !== "none" && charge !== "letters");

export function startingEmblem(name: string): TeamEmblem {
  return {
    shape: "heater",
    pattern: "plain",
    charge: "letters",
    size: "medium",
    letters: crestInitials(name),
    field: "primary",
    division: "secondary",
    ink: "secondary",
    trim: "secondary",
  };
}

function randomItem<T>(items: readonly T[], roll: () => number): T | undefined {
  return items[Math.floor(roll() * items.length)];
}

export function shuffledEmblem(emblem: TeamEmblem, roll: () => number): TeamEmblem {
  return {
    ...emblem,
    shape: randomItem(EMBLEM_SHAPES, roll) ?? emblem.shape,
    pattern: randomItem(EMBLEM_PATTERNS, roll) ?? emblem.pattern,
    charge: randomItem(PICTURES, roll) ?? emblem.charge,
    size: roll() < 0.5 ? "medium" : "large",
  };
}

const INK_SETTERS: Record<InkSlot, (emblem: TeamEmblem, ink: EmblemInk) => TeamEmblem> = {
  field: (emblem, field) => ({ ...emblem, field }),
  division: (emblem, division) => ({ ...emblem, division }),
  ink: (emblem, ink) => ({ ...emblem, ink }),
  trim: (emblem, trim) => ({ ...emblem, trim }),
};

export function withInk(emblem: TeamEmblem, slot: InkSlot, ink: EmblemInk): TeamEmblem {
  return INK_SETTERS[slot](emblem, ink);
}

export function optionLabel(key: string): string {
  const words = key.replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
