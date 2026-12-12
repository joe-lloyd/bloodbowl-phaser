import type { CompetitionFixture } from "./types";

export function bracketRounds(fixtures: CompetitionFixture[]) {
  return [...new Set(fixtures.map((fixture) => fixture.round))].sort((a, b) => a - b);
}

export function indexBracket(fixtures: CompetitionFixture[]) {
  if (fixtures.length === 0) return null;
  const rounds = bracketRounds(fixtures);
  return {
    firstRound: Math.min(...rounds),
    lastRound: Math.max(...rounds),
    byRoundOrder: new Map(
      fixtures.map((fixture) => [
        `${String(fixture.round)}:${String(fixture.order)}`,
        fixture,
      ])
    ),
  };
}
