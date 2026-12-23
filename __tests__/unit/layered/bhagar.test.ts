import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";

it.each([
  { player: "bhagar_bone_giant", hand: { x: -9.6, y: -69.6 } },
  { player: "bhagar_bone_giant_catcher", hand: { x: -4.4, y: -71.8 } },
])("releases a pass from the throwing hand of $player", ({ player, hand }) => {
  expect(ballGrip(player, "pass/se/8")).toEqual(hand);
});
