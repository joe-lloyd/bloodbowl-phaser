import { type FieldPlayer as Player } from "./board";
import { catchTarget } from "../../game/rules/rollPreview";
import { holdsMeasure } from "../../game/inducements/matchInducements";
import { DesperateMeasure } from "../../game/inducements/desperateMeasures";
import type { Context } from "./activationContext";

export const SET_PIECE_ROLL = 2;

export const setPieceCards = (c: Context): boolean[] =>
  holdsMeasure(c.board.gs.getState(), c.board.us, DesperateMeasure.SET_PIECE)
    ? [false, true]
    : [false];

export const catchRollFor = (c: Context, mate: Player, setPiece: boolean) =>
  setPiece
    ? SET_PIECE_ROLL
    : catchTarget(mate, c.board.theirs, c.board.gs.getState(), "pass");
