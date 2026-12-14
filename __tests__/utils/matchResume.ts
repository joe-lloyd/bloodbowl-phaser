import { HeadlessGame } from "../../src/headless/HeadlessGame";
import {
  type CreateMatchSaveInput,
  createMatchSave,
} from "../../src/headless/serialization";

const saveFields = (game: HeadlessGame): CreateMatchSaveInput => ({
  state: game.ctx.gameService.getState(),
  teams: [game.ctx.teams[0], game.ctx.teams[1]],
  drive: {
    kickingTeamId: game.ctx.teams[0].id,
    receivingTeamId: game.ctx.teams[1].id,
  },
  rng: game.ctx.rng.captureState(),
  matchStats: game.ctx.matchStats.captureState(),
});

export const resumeMatch = (game: HeadlessGame) =>
  new HeadlessGame({ matchSave: createMatchSave(saveFields(game)) });

export const resumeMatchWithTurns = (game: HeadlessGame) =>
  new HeadlessGame({
    matchSave: createMatchSave({
      ...saveFields(game),
      turnManager: game.ctx.gameService.captureTurnManagerState(),
    }),
  });

export const saveAt = (game: HeadlessGame, savedAt: number) =>
  createMatchSave({ ...saveFields(game), savedAt });
