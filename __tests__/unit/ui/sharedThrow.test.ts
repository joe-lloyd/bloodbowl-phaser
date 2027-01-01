import { describe, expect, it } from "vitest";
import { isSharedThrow, sharedEvent, sharedText } from "../../../src/ui/components/hud/sharedThrow";
import { resultRows } from "../../../src/ui/dice/resultRows";

const roll = (rollType: string, value: number, failed = false) => ({ rollType, value, failed });

describe("dice thrown together for both teams", () => {
  it.each([
    ["Dodgy Snack: D6 for Orcs, lower roll eats the snack", "Dodgy Snack: D6 for Humans, lower roll eats the snack", true],
    ["Sweltering Heat — Orcs", "Sweltering Heat — Humans", true],
    ["Dodgy Snack: D16 picks which Orcs player", "Bats!: D16 picks which Orcs player", false],
    ["Dodge (Grim)", "Dodge (Grim)", false],
  ])("%s with %s: %s", (first, next, together) => {
    expect(isSharedThrow(first, next)).toBe(together);
  });

  it.each([
    "Lost Ball: D6, 1-3 a conch shell, 4-6 a beach ball",
    "Rousted: D6, 1-3 forward, 4-6 back",
    "High Tide: D6 picks a Wide Zone, 1-3 top, 4-6 bottom",
    "Monster Wave: direction",
  ])("leaves the one die of %s with its own words", (rollType) => {
    expect(sharedEvent(rollType)).toBeUndefined();
  });

  it("keeps a whole name that has the word for in it", () => {
    const rolls = [roll("Dodgy Snack: D6 for Fight for Glory, lower roll eats the snack", 2)];
    expect(sharedText("Dodgy Snack", rolls).result).toBe("Fight for Glory 2");
  });

  it("shows what each team rolled, with its bonus", () => {
    const text = sharedText("Cheering Fans", [
      roll("Cheering Fans: D6 + 2 Cheerleaders for Orcs, higher total gets an extra assist", 4),
      roll("Cheering Fans: D6 for Humans, higher total gets an extra assist", 5),
    ]);
    expect(text).toMatchObject({ title: "Higher total gets an extra assist", result: "Orcs 4+2 · Humans 5", struck: [] });
  });

  it.each([
    [[6, 2, 6], "Stunned: P0, P2", [0, 2]],
    [[1, 2, 3], "Stunned: nobody", []],
  ])("names the players a riot of %j hits", (values, result, struck) => {
    const rolls = values.map((value, index) => roll(`Riot!: D6 for P${String(index)}, a 6 is Stunned`, value));
    expect(sharedText("Riot!", rolls)).toMatchObject({ result, struck });
  });

  it("marks no die that only picks a player", () => {
    const rolls = [6, 7, 8].map((value) => roll("Pitch Invasion: D16 picks which Orcs player", value));
    expect(sharedText("Pitch Invasion", rolls)).toMatchObject({ result: "Picks a player", struck: [] });
  });

  it("names who the pony trampled", () => {
    const rolls = [roll("Stray Pony: Dodge (Grim)", 2, true), roll("Stray Pony: Dodge (Bork)", 5)];
    expect(sharedText("Stray Pony", rolls)).toMatchObject({ result: "Trampled: Grim", struck: [0] });
  });

  it("puts each team on its own row once there are more than six dice", () => {
    expect(resultRows(["a", "a", "b"])).toEqual([[0, 1, 2]]);
    expect(resultRows(["a", "a", "a", "a", "a", "b", "b"])).toEqual([[0, 1, 2, 3, 4], [5, 6]]);
    expect(resultRows(["a", "a", "a", "a", "a", "a", "a"])).toEqual([[0, 1, 2, 3], [4, 5, 6]]);
  });
});
