import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";

it.each([
  { player: "dustgoblin_giant", hand: { x: -9.6, y: -69 } },
  { player: "dustgoblin_scorpion", hand: { x: -9.7, y: 2 } },
  { player: "dustgoblin_ushabti", hand: { x: -7.7, y: -58.2 } },
])("releases a pass from the throwing hand of $player", ({ player, hand }) => {
  expect(ballGrip(player, "pass/se/8")).toEqual(hand);
});
