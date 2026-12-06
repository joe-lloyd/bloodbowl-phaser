import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { findSeed } from "../../src/game/rules-lab";
import {
  INTERCEPTION_SCENARIO,
  INTERCEPTION_SCENARIOS,
} from "../../src/data/ruleScenarios/passing";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type Scenario } from "../../src/types/Scenario";
import { describeRuleOutcomes } from "../utils/rule-outcomes";

const scenario: Scenario = {
  id: INTERCEPTION_SCENARIO.id,
  name: INTERCEPTION_SCENARIO.name,
  description: INTERCEPTION_SCENARIO.description,
  setup: INTERCEPTION_SCENARIO.setup,
};

describeRuleOutcomes("interception scenario", INTERCEPTION_SCENARIOS);

async function offeredInterception() {
  const { seed } = await findSeed(INTERCEPTION_SCENARIO, "offered");
  const game = new HeadlessGame({ scenario, seed });
  return { game, passerId: fixtureValue(game.ctx.teams[0].players[0]).id };
}

async function passTo(game: HeadlessGame, passerId: string) {
  await game.execute({
    type: "declare-action",
    playerId: passerId,
    action: "pass",
  });
  return game.execute({ type: "pass", playerId: passerId, x: 10, y: 5 });
}

describe("interception protocol round-trip", () => {
  it("surfaces the interception as a pendingDecision the defending coach replies to", async () => {
    const { game, passerId } = await offeredInterception();
    const interceptorId = fixtureValue(game.ctx.teams[1].players[0]).id;

    const res = await passTo(game, passerId);

    expect(res.pendingDecision).toMatchObject({
      type: "interception",
      chooserTeamId: game.ctx.teams[1].id,
      candidates: [{ playerId: interceptorId }],
    });

    const blocked = await game.execute({ type: "end-turn" });
    expect(blocked.ok).toBe(false);

    const reply = await game.execute({
      type: "choose-interception",
      playerId: interceptorId,
    });
    expect(reply.ok).toBe(true);
    expect(reply.pendingDecision).toBeNull();
  });

  it("accepts a bare decline reply", async () => {
    const { game, passerId } = await offeredInterception();

    const res = await passTo(game, passerId);
    expect(res.pendingDecision?.type).toBe("interception");

    const declined = await game.execute({ type: "choose-interception" });
    expect(declined.ok).toBe(true);
    expect(declined.pendingDecision).toBeNull();
  });
});
