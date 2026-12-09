import { describe, expect, it } from "vitest";
import { toDice } from "../../../src/ui/components/hud/diceTrayData";

const roll = (diceType: string, value: number) => ({
  rollType: "Test roll",
  diceType,
  value,
  total: value,
  description: "",
});

describe("toDice", () => {
  it.each([
    ["a D6 is thrown as a d6", roll("1d6", 6), { kind: "d6", values: [6] }],
    ["a D8 direction is thrown as a d8", roll("1d8", 7), { kind: "d8", values: [7] }],
    ["a D16 is thrown as a d16", roll("1d16", 12), { kind: "d16", values: [12] }],
    ["a value past the die's sides is not thrown", roll("1d8", 9), null],
    ["an unknown die is not thrown", roll("1d3", 2), null],
  ])("%s", (_, event, expected) => {
    expect(toDice(event)).toEqual(expected);
  });
});
