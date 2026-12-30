import { HeadlessGame } from "../headless/HeadlessGame";
import { plannerCoach } from "../simulation/ai/planner";
import type { Coach } from "../simulation/coach";
import { runMatch } from "../simulation/runMatch";
import type { CompetitionDoc } from "./types";
import { prepareFixture, settleFixture, type SimulationOptions } from "./fixtureResults";

export { currentRound, simulatableFixtures } from "./fixtureResults";

interface ObservedFixtureOptions extends SimulationOptions {
  coach?: Coach;
  inspect?: (game: HeadlessGame) => void;
}

export async function simulateFixture(
  competition: CompetitionDoc,
  fixtureId: string,
  options: ObservedFixtureOptions = {}
) {
  const prepared = prepareFixture(competition, fixtureId, options);
  const { home, away, seed, opening } = prepared;
  const game = new HeadlessGame(opening);
  options.inspect?.(game);

  const coach = options.coach ?? plannerCoach;
  const recording = await runMatch({
    seed,
    rosters: [home.rosterName, away.rosterName],
    coaches: [coach, coach],
    game,
    inducements: false,
  });
  const engine = game.ctx.gameService;
  const result = await settleFixture(prepared, {
    teams: { home: engine.getTeam(home.id) ?? home, away: engine.getTeam(away.id) ?? away },
    state: engine.getState(),
    tracker: game.ctx.matchStats,
  });
  return { ...result, recording };
}
