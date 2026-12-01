import type { Board } from "./board";
import { holdsMeasure } from "../../game/inducements/matchInducements";
import { DesperateMeasure } from "../../game/inducements/desperateMeasures";

export const SET_PIECE_ROLL = 2;

export const holdsSetPiece = (board: Board): boolean =>
  holdsMeasure(board.gs.getState(), board.us, DesperateMeasure.SET_PIECE);
