import { describe, expect, it } from "vitest";
import { decisionOrderViolations } from "../../../src/simulation/decisionOrder";
import { type PendingDecision } from "../../../src/headless/protocol";
import { GameEventNames } from "../../../src/types/events";

const blockRoll = (defenderId: string) => ({
  name: GameEventNames.BlockDiceRolled,
  data: { attackerId: "a1", defenderId, isAttackerChoice: true, results: ["POW"] },
});

const firstBlock: PendingDecision = {
  type: "block-dice",
  attackerId: "a1",
  defenderId: "d1",
  chooserTeamId: "t1",
  options: [],
};

const rules = (found: { rule: string }[]) => found.map((v) => v.rule);

describe("decision order", () => {
  it("accepts a second block rolled after the first one was answered", () => {
    const found = decisionOrderViolations(
      { type: "choose-block-result", index: 0 },
      firstBlock,
      { events: [blockRoll("d2")] }
    );
    expect(rules(found)).toEqual([]);
  });

  it("flags a second block rolled while the first still waits", () => {
    const found = decisionOrderViolations(
      { type: "end-turn" },
      firstBlock,
      { events: [blockRoll("d2")] }
    );
    expect(rules(found)).toEqual(["decision-replaced"]);
  });

  it("flags an armour roll made before the coach picks the block result", () => {
    const found = decisionOrderViolations({ type: "block", attackerId: "a1", defenderId: "d1" }, null, {
      events: [blockRoll("d1"), { name: GameEventNames.ArmorRolled }],
    });
    expect(rules(found)).toEqual(["roll-while-decision-open"]);
  });

  it("lets a resolved re-roll choice roll again", () => {
    const found = decisionOrderViolations({ type: "move", playerId: "p1", path: [] }, null, {
      events: [
        { name: GameEventNames.DiceRoll },
        {
          name: GameEventNames.DecisionRequested,
          data: { type: "reroll", playerId: "p1", chooserTeamId: "t1", rollKind: "dodge", sources: [], roll: 1 },
        },
        { name: GameEventNames.DecisionResolved },
        { name: GameEventNames.DiceRoll },
      ],
    });
    expect(rules(found)).toEqual([]);
  });
});
