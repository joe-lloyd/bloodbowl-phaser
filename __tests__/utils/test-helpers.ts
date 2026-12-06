import { vi } from "vitest";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { HeadlessCommand } from "../../src/headless/protocol";
import { fixtureValue } from "../../src/testing/fixtureValue";

export const forceDice = (
  rng: { rollMultipleDice(count: number, sides: number): number[] },
  values: number[]
) => {
  const queue = [...values];
  const real = rng.rollMultipleDice.bind(rng);
  rng.rollMultipleDice = vi.fn<[count: number, sides: number], number[]>(
    (count, sides) =>
      Array.from(
        { length: count },
        () => queue.shift() ?? fixtureValue(real(1, sides)[0])
      )
  );
};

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
