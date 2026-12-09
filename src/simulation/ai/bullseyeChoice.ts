import { type ScatterChoice } from "../../types/decisions";
import { chebyshev } from "../../game/rules/chebyshev";
import { isOnPitch } from "../../game/rules/pitchSquares";
import { D8_DIRECTIONS, scatterPath } from "../../game/rules/scatter";

const OFF_PITCH_MISS = 6;

function miss(aim: ScatterChoice["aim"], directions: readonly number[]): number {
  const landing = scatterPath(aim, directions).at(-1) ?? aim;
  return isOnPitch(landing) ? chebyshev(aim, landing) : OFF_PITCH_MISS;
}

function missAfterReroll({ aim, directions }: ScatterChoice, step: number): number {
  const total = D8_DIRECTIONS.reduce(
    (sum, reroll) =>
      sum +
      miss(
        aim,
        directions.map((direction, index) => (index === step ? reroll : direction))
      ),
    0
  );
  return total / D8_DIRECTIONS.length;
}

export function rerollsScatter(choice: ScatterChoice): boolean {
  const applied = scatterPath(choice.aim, choice.directions).length;
  let best = -1;
  let bestMiss = miss(choice.aim, choice.directions);
  for (let step = 0; step < applied; step++) {
    const expected = missAfterReroll(choice, step);
    if (expected >= bestMiss) continue;
    best = step;
    bestMiss = expected;
  }
  return best === choice.step;
}
