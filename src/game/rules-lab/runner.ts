import { HeadlessGame } from "../../headless/HeadlessGame";
import type { Scenario } from "../../types/Scenario";
import type { RuleConfig, ScriptResult } from "./types";
import { playScript, searchSeeds, type FoundSeed } from "./script";

export { answerDecision, resolveRef, type FoundSeed } from "./script";

function createRuleGame(config: RuleConfig, seed: number): HeadlessGame {
  const scenario: Scenario = {
    id: `rule-config-${config.id}`,
    name: config.name,
    description: config.description,
    setup: config.setup,
  };
  const game = new HeadlessGame({ scenario, seed });
  if (config.setup.turn !== undefined) {
    game.ctx.gameService.seedTurnCounts(config.setup.turn);
  }
  if (config.rerolls?.team1) game.ctx.teams[0].rerolls = config.rerolls.team1;
  if (config.rerolls?.team2) game.ctx.teams[1].rerolls = config.rerolls.team2;
  return game;
}

export async function runRuleConfig(
  config: RuleConfig,
  seed: number,
  prepareGame?: (game: HeadlessGame) => void | Promise<void>
): Promise<ScriptResult<HeadlessGame>> {
  const game = createRuleGame(config, seed);
  await prepareGame?.(game);

  return playScript(config, game);
}

export function findSeed(
  config: RuleConfig,
  outcomeId: string,
  opts?: { from?: number; limit?: number }
): Promise<FoundSeed> {
  return searchSeeds(config, outcomeId, { ...opts, run: runRuleConfig });
}
