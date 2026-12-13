import { expect, it } from "vitest";
import { paintSlot } from "../../../src/ui/components/TeamBuilder/teamPalette";

const KIT = { primary: 0x8e1b1b, secondary: 0xffffff };

it.each([
  { name: "a new primary keeps the secondary", slot: "primary", color: 0x1e3a5f, expected: { primary: 0x1e3a5f, secondary: 0xffffff } },
  { name: "a new secondary keeps the primary", slot: "secondary", color: 0x000000, expected: { primary: 0x8e1b1b, secondary: 0x000000 } },
  { name: "the secondary picked as primary swaps them", slot: "primary", color: 0xffffff, expected: { primary: 0xffffff, secondary: 0x8e1b1b } },
  { name: "the primary picked as secondary swaps them", slot: "secondary", color: 0x8e1b1b, expected: { primary: 0xffffff, secondary: 0x8e1b1b } },
] as const)("$name", ({ slot, color, expected }) => {
  expect(paintSlot(KIT, slot, color)).toEqual(expected);
});
