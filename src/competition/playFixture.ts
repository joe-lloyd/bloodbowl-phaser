import { loadRustModule, readRustSave } from "../boundary/rustHost";
import { MatchStats } from "../game/progression/MatchStats";
import { restoreMatchSave } from "../headless/serialization";
import { EventBus } from "../services/EventBus";
import { prepareFixture, settleFixture, type SimulationOptions } from "./fixtureResults";
import type { CompetitionDoc } from "./types";

export async function playFixture(
  competition: CompetitionDoc,
  fixtureId: string,
  options: SimulationOptions = {}
) {
  const prepared = prepareFixture(competition, fixtureId, options);
  const { seed, opening } = prepared;
  const { Rival } = await loadRustModule();
  const save = readRustSave(Rival.playFixture(JSON.stringify({
    ...opening,
    ...opening.format,
  }), seed));
  const { state, teams } = restoreMatchSave(save);
  const tracker = new MatchStats(new EventBus(), teams, true);
  tracker.restoreState(save.matchStats);
  const [home, away] = teams;
  return settleFixture(prepared, { teams: { home, away }, state, tracker });
}
