import { z } from "zod";
import type { GameType } from "../../../src/game/variants/gameTypes";
import {
  DEFAULT_WEIGHTS,
  GAME_TYPE_WEIGHTS,
  parseWeightFile,
  ROSTER_WEIGHTS,
} from "../../../src/simulation/ai/weights";
import type { CandidateWeights } from "../policy-study/candidate";

const weightFile = z.record(z.string(), z.unknown());

export function weightsIn(file: unknown, gameType: GameType): CandidateWeights {
  const {
    rosters = ROSTER_WEIGHTS,
    gameTypes = {},
    ...named
  } = weightFile.parse(file);
  const read = parseWeightFile({ ...named, rosters, gameTypes });
  const changed = Object.fromEntries(
    Object.entries(read.weights).filter(([name]) => name in named)
  );
  return {
    weights: {
      ...DEFAULT_WEIGHTS,
      ...GAME_TYPE_WEIGHTS[gameType],
      ...changed,
      ...read.gameTypes[gameType],
    },
    rosters: read.rosters,
    gameTypes: {},
  };
}
