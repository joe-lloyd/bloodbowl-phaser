import { expect, it } from "vitest";
import { opensMatch } from "../../../src/ui/components/menu/menuSections";

it.each([
  ["/play", true],
  ["/play/computer", true],
  ["/online/play/QWERTY", true],
  ["/deathbowl/play", true],
  ["/sand-box", true],
  ["/kickoff-playground", true],
  ["/", false],
  ["/players", false],
  ["/deathbowl", false],
  ["/online/lobby/QWERTY", false],
  ["/leagues/season-1", false],
  ["/career", false],
])("the back arrow treats %s as a match page: %s", (path, match) => {
  expect(opensMatch(path)).toBe(match);
});
