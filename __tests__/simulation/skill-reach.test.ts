import { describe, expect, it } from "vitest";
import { SkillType as S } from "../../src/types/Skills";
import { PlayerCondition } from "../../src/types/Player";
import type { PlayerPlacement } from "../../src/types/Scenario";
import { context } from "../../src/simulation/ai/activationContext";
import { readBoard } from "../../src/simulation/ai/board";
import { features } from "../../src/simulation/ai/evaluate";
import { throwSpots } from "../../src/simulation/ai/throwSpots";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { fieldPlayer } from "./fixtures";
import { at, board } from "./every-option/setup";

function flight(skills: S[], markers: PlayerPlacement[]) {
  const game = board({
    team1Placements: [
      at(0, [5, 5], { stats: { PA: 2 }, skills, hasBall: true }),
      at(1, [12, 5]),
    ],
    team2Placements: markers,
  });
  const b = readBoard(game, game.ctx.teams[0].id);
  const c = context({ board: b, w: DEFAULT_WEIGHTS, available: new Map() });
  const carrier = fieldPlayer(b.ours[0]);
  const mate = fieldPlayer(b.ours[1]);
  const [spot] = throwSpots({ c, carrier, mate, setPiece: false }, [null]);
  return spot?.intercepted;
}

const marker = (skills: S[]) => at(0, [8, 5], { stats: { AG: 3 }, skills });

describe("the chance an accurate pass gets through", () => {
  it("only Very Long Legs can intercept Cloud Burster", () => {
    expect(flight([], [marker([])])).toBeCloseTo(5 / 6);
    expect(flight([S.CLOUD_BURSTER], [marker([])])).toBe(1);
    expect(flight([S.CLOUD_BURSTER], [marker([S.VERY_LONG_LEGS])])).toBeCloseTo(
      1 / 2
    );
  });

  it("an opposing team gets one attempt by its most likely interceptor", () => {
    expect(
      flight([], [marker([]), at(1, [9, 5], { stats: { AG: 2 }, skills: [] })])
    ).toBeCloseTo(4 / 6);
  });

  it("ignores opponents who cannot attempt the interception", () => {
    expect(
      flight(
        [],
        [
          marker([S.NO_BALL]),
          at(1, [9, 5], { conditions: [PlayerCondition.DISTRACTED] }),
        ]
      )
    ).toBe(1);
  });
});

function reach(skills: S[]) {
  const game = board({
    team1Placements: [
      at(0, [10, 5], { stats: { MA: 6 }, hasBall: true, skills }),
    ],
  });
  return game.ctx.teams.map((team) => features(readBoard(game, team.id)));
}

it("both teams see that a carrier with Sprint can score from nine squares", () => {
  const [ours, theirs] = reach([S.SPRINT]);
  expect(ours?.oursInReach).toBe(1);
  expect(theirs?.theirsInReach).toBe(1);
  expect(reach([])[0]?.oursInReach).toBe(0);
});
