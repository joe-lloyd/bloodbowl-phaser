import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { gameSnapshotSchema } from "../../../src/boundary/schemas/GameSnapshot";
import { turnManagerStateSchema } from "../../../src/boundary/schemas/TurnManagerState";
import { teamsOf } from "../../../src/game/seating";
import { activateStateFormat } from "../../../src/game/variants/activeMatch";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { type MatchSave, serializeGameState } from "../../../src/headless/serialization";
import { type Board, readBoard } from "../../../src/simulation/ai/board";

const BROTLI = {
  params: {
    [constants.BROTLI_PARAM_QUALITY]: 5,
    [constants.BROTLI_PARAM_LGWIN]: 24,
  },
};

export function boardLine(board: Board, row: number): string {
  const { gs } = board;
  const teams = teamsOf(gs.getSeating());
  return JSON.stringify({
    row,
    us: board.us,
    snapshot: serializeGameState(gs.getState(), teams),
    turnManager: gs.captureTurnManagerState(),
  });
}

export function pack(lines: readonly string[]): Buffer {
  const body = brotliCompressSync(Buffer.from(lines.join("\n")), BROTLI);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length);
  return Buffer.concat([size, body]);
}

export function unpack(file: Buffer): string[] {
  const lines: string[] = [];
  for (let at = 0; at < file.length; ) {
    const size = file.readUInt32LE(at);
    const text = brotliDecompressSync(file.subarray(at + 4, at + 4 + size)).toString("utf8");
    for (const line of text.split("\n")) lines.push(line);
    at += 4 + size;
  }
  return lines;
}

const rowSchema = z.object({
  row: z.number(),
  us: z.string(),
  snapshot: gameSnapshotSchema,
  turnManager: turnManagerStateSchema,
});

export function rebuild(base: MatchSave, line: string): { row: number; board: Board } {
  const { row, us, snapshot, turnManager } = parseJson(line, rowSchema);
  const save: MatchSave = { ...base, snapshot, turnManager };
  activateStateFormat(snapshot);
  return { row, board: readBoard(new HeadlessGame({ matchSave: save }), us) };
}
