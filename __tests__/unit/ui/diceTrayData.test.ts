import { describe, expect, it } from "vitest";
import { rolledTogether, toDice } from "../../../src/ui/components/hud/diceTrayData";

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

describe("rolledTogether", () => {
  it.each([
    { name: "the kick-off deviate D8 and its distance", first: "Kickoff Deviate Direction", then: "Kickoff Deviate Distance", together: true },
    { name: "a throw-in's direction and distance", first: "Throw-in Direction", then: "Throw-in Distance", together: true },
    { name: "an Armour Roll and the Injury Roll it may lead to", first: "Armour Roll", then: "Injury Roll", together: false },
    { name: "an Injury Roll and the Casualty roll it may lead to", first: "Injury Roll", then: "Casualty D6", together: false },
    { name: "a pair in the wrong order", first: "Kickoff Deviate Distance", then: "Kickoff Deviate Direction", together: false },
  ])("$name", ({ first, then, together }) => {
    expect(rolledTogether(first, then)).toBe(together);
  });
});
