import { z } from "zod";
import { vi } from "vitest";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type {
  CommandResponse,
  HeadlessCommand,
} from "../../src/headless/protocol";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { GameEventNames } from "../../src/types/events";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { PlayerStatus } from "../../src/types/Player";
import type { ScenarioSetup } from "../../src/types/Scenario";

export const forceDice = (
  rng: { rollMultipleDice(count: number, sides: number): number[] },
  values: number[]
) => {
  const queue = [...values];
  const real = rng.rollMultipleDice.bind(rng);
  rng.rollMultipleDice = vi.fn<(...args: [count: number, sides: number]) => number[]>(
    (count, sides) =>
      Array.from(
        { length: count },
        () => queue.shift() ?? fixtureValue(real(1, sides)[0])
      )
  );
};

export async function settleUntil(done: () => boolean) {
  for (let i = 0; i < 50 && !done(); i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

export const foulAddingAllAssists = async (
  game: HeadlessGame,
  command: Extract<HeadlessCommand, { type: "foul" }>
) => {
  const response = await game.execute(command);
  const pending = response.pendingDecision;
  if (pending?.type !== "foul-assists") return response;
  const reply = await game.execute({
    type: "choose-foul-assists",
    count: pending.available,
  });
  return { ...reply, events: [...response.events, ...reply.events] };
};

export const diceRollTotals = (
  events: CommandResponse["events"],
  matches: (rollType: string) => boolean
) =>
  events
    .filter((event) => event.name === GameEventNames.DiceRoll)
    .map((event) =>
      z.object({ rollType: z.string(), total: z.number() }).parse(event.data)
    )
    .filter((roll) => matches(roll.rollType))
    .map((roll) => roll.total);

export const besideProneSetup = (): ScenarioSetup => ({
  team1Placements: [
    { playerIndex: 0, x: 10, y: 5 },
    { playerIndex: 1, x: 10, y: 6 },
  ],
  team2Placements: [
    { playerIndex: 0, x: 11, y: 5, status: PlayerStatus.PRONE },
  ],
  activeTeam: "team1",
  phase: GamePhase.PLAY,
  subPhase: SubPhase.TURN_RECEIVING,
  ballPosition: { x: 1, y: 1 },
});
