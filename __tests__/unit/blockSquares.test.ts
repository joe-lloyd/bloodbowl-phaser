import { expect, it } from "vitest";
import { withPushSquare } from "../../src/scenes/actionOnScreen";

const attacker = { x: 11, y: 7 };

it.each([
  { squares: [attacker, { x: 10, y: 7 }], shown: [attacker, { x: 10, y: 7 }, { x: 9, y: 7 }] },
  { squares: [attacker, { x: 12, y: 8 }], shown: [attacker, { x: 12, y: 8 }, { x: 13, y: 9 }] },
  { squares: [attacker], shown: [attacker] },
  { squares: [], shown: [] },
])("shows the square a straight push leads to, if both players are on the pitch", ({ squares, shown }) => {
  expect(withPushSquare(squares)).toEqual(shown);
});
