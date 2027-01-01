import { expect } from "vitest";
import { type HeadlessGame } from "../../src/headless/HeadlessGame";
import { type CommandResponse } from "../../src/headless/protocol";
import { type GameSnapshot } from "../../src/headless/serialization";
import { GameEventNames } from "../../src/types/events";
import { GamePhase } from "../../src/types/GameState";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { ARGUE_DECISION } from "../../src/game/operations/refereeCall";
import { type GameOperation } from "../../src/game/core/GameOperation";
import { foulAddingAllAssists, settleUntil } from "./test-helpers";

export async function declareFoul(
  game: HeadlessGame,
  playerId: string,
  { x, y }: { x: number; y: number }
) {
  await game.execute({ type: "declare-action", playerId, action: "foul" });
  return foulAddingAllAssists(game, { type: "foul", playerId, x, y });
}

export async function argueTheCall(
  game: HeadlessGame,
  response: CommandResponse,
  accept = true
): Promise<CommandResponse> {
  const pending = response.pendingDecision;
  if (pending?.type !== "reaction" || pending.skill !== ARGUE_DECISION)
    return response;
  const reply = await game.execute({ type: "use-reaction", accept });
  return { ...reply, events: [...response.events, ...reply.events] };
}

export async function runUntilDecision(game: HeadlessGame, op: GameOperation) {
  game.ctx.gameService.flowManager.add(op, true);
  await settleUntil(() => game.pendingDecision() !== null);
}

async function declareAndMove(
  game: HeadlessGame,
  action: "move" | "blitz",
  { playerId, path }: { playerId: string; path: { x: number; y: number }[] }
) {
  await game.execute({ type: "declare-action", playerId, action });
  return game.execute({ type: "move", playerId, path });
}

export function declareMove(
  game: HeadlessGame,
  playerId: string,
  path: { x: number; y: number }[]
) {
  return declareAndMove(game, "move", { playerId, path });
}

export function declareBlitzMove(
  game: HeadlessGame,
  playerId: string,
  path: { x: number; y: number }[]
) {
  return declareAndMove(game, "blitz", { playerId, path });
}

export async function declarePass(
  game: HeadlessGame,
  playerId: string,
  { x, y }: { x: number; y: number }
) {
  await game.execute({ type: "declare-action", playerId, action: "pass" });
  return game.execute({ type: "pass", playerId, x, y });
}

export function expectSingleTurnover(names: readonly string[]) {
  expect(names.filter((n) => n === GameEventNames.Turnover)).toHaveLength(1);
  expect(names.filter((n) => n === GameEventNames.TurnStarted)).toHaveLength(1);
}

export function snapshotPlayer(
  snapshot: GameSnapshot,
  teamIndex: number,
  playerId: string
) {
  return fixtureValue(
    fixtureValue(snapshot.teams[teamIndex]).players.find(
      (p) => p.id === playerId
    )
  );
}

export function expectTouchdownReset(
  game: HeadlessGame,
  response: CommandResponse
) {
  expect(
    response.snapshot.score[fixtureValue(game.snapshot().teams[0]).id]
  ).toBe(1);
  expect(response.snapshot.phase).toBe(GamePhase.SETUP);
}
