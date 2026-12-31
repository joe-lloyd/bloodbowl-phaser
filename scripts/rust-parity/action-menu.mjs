import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Host, initSync } from "../../public/rust/web.js";
import { readActionMenu } from "../../src/boundary/actionMenu.ts";
import { findRuleConfig } from "../../src/data/ruleScenarios/index.ts";
import { SEVENS_FORMAT } from "../../src/game/variants/activeMatch.ts";
import { openingTeams } from "../../src/scenes/sandboxScenario.ts";

globalThis.location = new URL("https://example.test/sandbox");
initSync({ module: readFileSync(new URL("../../public/rust/web_bg.wasm", import.meta.url)) });

function checkSecondAction(scenarioId, skill) {
  const { config: { id, name, description, setup } } = findRuleConfig(scenarioId);
  const teams = openingTeams({ scenarioId });
  const scenario = { id, name, description, setup };
  const start = { teams, seed: 17, ...SEVENS_FORMAT, startingPhase: "SANDBOX_IDLE", scenario };
  const host = Host.offscreen(JSON.stringify(start), start.seed);
  try {
    const playerId = teams[0].players[setup.team1Placements[0].playerIndex].id;
    const available = () => readActionMenu(host.actionMenu(playerId)).availability;
    assert.equal(available()[skill], true);

    const position = JSON.parse(host.onlineState());
    const state = position.snapshot;
    state.activePlayer = { id: playerId, action: "move" };
    state.turn.movementUsed[playerId] = 1;
    host.resync(JSON.stringify(position));
    assert.equal(available()[skill], false);

    const razzleDazzle = { actions: ["move"], awaitingSecond: true };
    state.activePlayer = { id: playerId, action: null, razzleDazzle };
    host.resync(JSON.stringify(position));
    const second = available();
    assert.equal(second.move, false);
    assert.equal(second.blitz, false);
    assert.equal(second[skill], true);
    if (skill === "stab") assert.deepEqual(second.directBlockReplacements, ["stab"]);
  } finally {
    host.destroy();
    host.free();
  }
}

checkSecondAction("stab-basic", "stab");
checkSecondAction("throw-bomb", "throwBomb");
