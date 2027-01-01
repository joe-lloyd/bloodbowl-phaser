import { describe, expect, it } from "vitest";
import { isSharedThrow, sharedText } from "../../../src/ui/components/hud/sharedThrow";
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
