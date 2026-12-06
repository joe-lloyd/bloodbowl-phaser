import { z } from "zod";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type {
  CommandResponse,
  EmittedEvent,
} from "../../src/headless/protocol";
import type { Scenario } from "../../src/types/Scenario";
import type { Player } from "../../src/types/Player";
import { forceDice } from "./test-helpers";

export type Run = (command: unknown) => Promise<CommandResponse>;

export function recordRuns(game: HeadlessGame) {
  const events: EmittedEvent[] = [];
  const run: Run = async (command) => {
    const response = await game.execute(command);
    events.push(...response.events);
    return response;
  };
  return { events, run };
}

export const rolledDice = (events: EmittedEvent[]) =>
  events
    .filter((e) => e.name === "diceRoll")
    .map(
      (e) => z.object({ description: z.string() }).parse(e.data).description
    );

export function startSession(
  scenario: Scenario,
  seed: number,
  dice?: number[]
) {
  const game = new HeadlessGame({ scenario, seed });
  if (dice) forceDice(game.ctx.rng, dice);
  const { events, run } = recordRuns(game);
  return { game, events, run, rolled: () => rolledDice(events) };
}

export interface Duel {
  attacker: Player | undefined;
  defender: Player | undefined;
}

export async function declareBlock(
  run: Run,
  { attacker, defender }: Duel,
  action: "block" | "blitz" = "block"
) {
  await run({
    type: "declare-action",
    playerId: fixtureValue(attacker).id,
    action,
  });
  return run({
    type: "block",
    attackerId: fixtureValue(attacker).id,
    defenderId: fixtureValue(defender).id,
  });
}

export async function declareBlockAndChoose(
  run: Run,
  duel: Duel,
  action: "block" | "blitz" = "block"
) {
  await declareBlock(run, duel, action);
  return run({ type: "choose-block-result", index: 0 });
}

export async function declaredHandoff(scenario: Scenario, seed = 1) {
  const game = new HeadlessGame({ scenario, seed });
  const passerId = fixtureValue(game.ctx.teams[0].players[0]).id;
  const targetId = fixtureValue(game.ctx.teams[0].players[1]).id;
  await game.execute({
    type: "declare-action",
    playerId: passerId,
    action: "handoff",
  });
  return { game, passerId, targetId };
}
