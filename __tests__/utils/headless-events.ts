import { z } from "zod";
import type { CommandResponse, EmittedEvent } from "../../src/headless/protocol";
import { GameEventNames } from "../../src/types/events";

export function eventsNamed(events: EmittedEvent[], name: string): EmittedEvent[] {
  return events.filter((event) => event.name === name);
}

export function hasEvent(events: EmittedEvent[], name: string): boolean {
  return events.some((event) => event.name === name);
}

export function diceOf(events: EmittedEvent[]): string[] {
  return eventsNamed(events, GameEventNames.DiceRoll).map(
    (event) => z.object({ description: z.string() }).parse(event.data).description
  );
}

export function rollModifier(
  response: CommandResponse,
  rollPrefix: string
): number | undefined {
  const roll = response.events.find(
    (event) =>
      event.name === GameEventNames.DiceRoll &&
      z
        .object({ rollType: z.string() })
        .parse(event.data)
        .rollType.startsWith(rollPrefix)
  );
  if (!roll) return undefined;
  const data = z
    .object({ value: z.number(), total: z.number() })
    .parse(roll.data);
  return data.total - data.value;
}
