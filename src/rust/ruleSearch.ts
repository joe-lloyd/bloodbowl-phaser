import {
  loadRustModule, readChanges, readEventData, readFirstChanges, readReply, type RustHost,
} from "../boundary/rustHost";
import { playScript, searchSeeds } from "../game/rules-lab/script";
import type { RuleBoard, RuleConfig } from "../game/rules-lab/types";
import { serializeGameState } from "../headless/serialization";
import type { EmittedEvent } from "../headless/protocol";
import { openingTeams } from "../scenes/sandboxScenario";
import { EventBus } from "../services/EventBus";
import { Mirror } from "./Mirror";
import { RustGameService } from "./RustGameService";
import { newMatch } from "./RustMatch";

function scriptBoard(host: RustHost, mirror: Mirror): RuleBoard {
  const events: EmittedEvent[] = [];
  host.onEvent((name, data, changes) => {
    if (changes !== undefined) mirror.update(readChanges(changes));
    events.push({ name, data: readEventData(data) });
  });
  const snapshot = () => serializeGameState(mirror.state, mirror.teams);
  const gameService = new RustGameService({ host, mirror, eventBus: new EventBus() });
  return {
    ctx: { teams: mirror.teams, gameService },
    snapshot,
    execute(command) {
      const { ok, reason } = readReply(host.execute(JSON.stringify(command)));
      if (!host.isCaughtUp()) throw new Error("The rule search paused for a presentation.");
      const changes = host.changes();
      if (changes) mirror.update(readChanges(changes));
      return Promise.resolve({
        ok, ...(reason !== undefined && { reason }), events: events.splice(0),
        snapshot: snapshot(), pendingDecision: mirror.pending,
      });
    },
  };
}

function seedOpening(config: RuleConfig) {
  const teams = openingTeams({ scenarioId: config.id });
  if (config.rerolls?.team1 !== undefined) teams[0].rerolls = config.rerolls.team1;
  if (config.rerolls?.team2 !== undefined) teams[1].rerolls = config.rerolls.team2;
  const { id, name, description, setup } = config;
  return { teams, lab: { scenario: { id, name, description, setup } } };
}

export async function findRuleSeed(config: RuleConfig, outcomeId: string) {
  const { Host } = await loadRustModule();
  let active: RustHost | undefined;
  const release = () => {
    active?.destroy();
    active?.free();
    active = undefined;
  };
  function run(rule: RuleConfig, seed: number) {
    release();
    const start = seedOpening(rule);
    const host = Host.offscreen(newMatch(start, seed), seed);
    active = host;
    const first = readFirstChanges(host.changes() ?? "{}");
    const mirror = new Mirror({ teams: start.teams, first });
    return playScript(rule, scriptBoard(host, mirror));
  }
  try {
    const found = await searchSeeds(config, outcomeId, { run });
    return found.seed;
  } finally {
    release();
  }
}
