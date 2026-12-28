import { expect, it } from "vitest";
import type { GameType } from "../../src/game/variants/gameTypes";
import { verdictOn } from "../../scripts/coach/quick-test/verdict";
import { weightsIn } from "../../scripts/coach/quick-test/weightFile";

it("puts a named weight over a game type's own and keeps the rest as shipped", () => {
  const file = { cageKeep: 10, gameTypes: { "beach-bowl": { cageKeep: 7 } } };
  const read = (gameType: GameType) => {
    const { cageKeep, sideline } = weightsIn(file, gameType).weights;
    return { cageKeep, sideline };
  };

  expect(read("sevens")).toEqual({ cageKeep: 10, sideline: 30 });
  expect(read("street-bowl")).toEqual({ cageKeep: 10, sideline: 24.6 });
  expect(read("beach-bowl")).toEqual({ cageKeep: 7, sideline: 30 });
  expect(() => weightsIn({ cageKep: 10 }, "sevens")).toThrow('unknown weight "cageKep"');
});

const units = (gameType: GameType, points: number[][], excluded = false) =>
  points.map((games) => ({
    gameType,
    points: games,
    excluded,
    thinking: { changed: 30, against: 40 },
  }));

it("calls a change better or worse only outside its margin", () => {
  const played = [
    ...units("sevens", [[1, 0.5], [1, 0.5], [0.5, 0.5], [1, 1]]),
    ...units("gutter-bowl", [[0, 0.5], [0, 0.5], [0.5, 0], [0.5, 0.5]]),
    ...units("street-bowl", [[1, 1], [0, -0.001]]),
    ...units("beach-bowl", [[1, 1]]),
    ...units("beach-bowl", [[0, 0]], true),
  ];

  expect(verdictOn(played, 40)).toEqual([
    "all games     +6.8 ± 21.0  no clear difference",
    "sevens       +25.0 ± 20.0  better",
    "gutter-bowl  -18.8 ± 12.3  worse",
    "street-bowl   +0.0 ± 98.0  no clear difference",
    "beach-bowl   too few games",
    "thinking     15.0 s a game against 20.0 s, 0.75 times",
    "stopped early: clear after 12 of 40 pairings",
    "1 pairings left out over an engine fault",
  ]);
  expect(verdictOn(played, 12).join("\n")).not.toContain("stopped early");
});
