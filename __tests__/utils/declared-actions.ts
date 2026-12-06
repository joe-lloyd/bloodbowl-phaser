import { z } from "zod";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type {
  CommandResponse,
  EmittedEvent,
  HeadlessCommand,
} from "../../src/headless/protocol";
import type { SwoopFacing } from "../../src/game/rules/throwTeammate";
import type { ActionType } from "../../src/types/events";
import { fixtureValue } from "../../src/testing/fixtureValue";

export function declareAction(
  game: HeadlessGame,
  playerId: string,
  action: ActionType
) {
  return game.execute({ type: "declare-action", playerId, action });
}

export async function declineRerolls(
  game: HeadlessGame,
  first: CommandResponse
) {
  const events = [...first.events];
  let response = first;
  while (response.pendingDecision?.type === "reroll") {
    response = await game.execute({ type: "use-reroll", accept: false });
    events.push(...response.events);
  }
  return { response, events };
}

export async function playAction(
  game: HeadlessGame,
  declaration: { playerId: string; action: ActionType },
  command: HeadlessCommand
) {
  await declareAction(game, declaration.playerId, declaration.action);
  return declineRerolls(game, await game.execute(command));
}

export function diceDescriptions(events: EmittedEvent[]): string[] {
  return events
    .filter((e) => e.name === "diceRoll")
    .map(
      (e) => z.object({ description: z.string() }).parse(e.data).description
    );
}

export async function throwTeamMate(
  game: HeadlessGame,
  aim: { x: number; y: number },
  swoopFacing?: SwoopFacing
) {
  const throwerId = fixtureValue(game.ctx.teams[0].players[0]).id;
  const teammateId = fixtureValue(game.ctx.teams[0].players[1]).id;
  await declareAction(game, throwerId, "throwTeamMate");
  return game.execute({
    type: "throw-teammate",
    throwerId,
    teammateId,
    ...aim,
    ...(swoopFacing && { swoopFacing }),
  });
}
