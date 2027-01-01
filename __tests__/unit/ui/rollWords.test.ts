import { describe, expect, it } from "vitest";
import { wordsOf } from "../../../src/ui/components/hud/rollWords";

describe("the words of a roll", () => {
  it.each([
    ["Bloodlust (Vlad)", "Bloodlust (Vlad): 1, needs 2+", { title: "Bloodlust", column: "Bloodlust", need: "2+" }],
    ["Always Hungry", "Always Hungry: 4", { title: "Always hungry", column: "Hungry", need: "2+" }],
    ["Always Hungry (Eat)", "", { title: "Eaten?", column: "Eaten", need: "2+" }],
    ["Foul Armour Roll (Grim)", "", { title: "Armour", column: "Armour" }],
    ["Shadowing (Grim)", "Shadowing (Grim): 4", { title: "Shadowing", column: "Shadowing" }],
    ["Lost Ball: D6, 1-3 a conch shell, 4-6 a beach ball", "", { title: "Lost Ball", column: "Lost Ball", note: "1-3 a conch shell, 4-6 a beach ball" }],
    ["High Tide: D6 picks a Wide Zone, 1-3 top, 4-6 bottom", "", { title: "High Tide", column: "High Tide", note: "picks a Wide Zone, 1-3 top, 4-6 bottom" }],
  ])("%s", (rollType, description, words) => {
    expect(wordsOf(rollType, description)).toEqual(words);
  });
});
