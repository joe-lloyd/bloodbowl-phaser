import { z } from "zod";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type Scenario } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { PlayerStatus } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import type { EmittedEvent } from "../../src/headless/protocol";
import { fixtureValue } from "../../src/testing/fixtureValue";

const BOTH_DOWN_SEED = 99;

const scenario: Scenario = {
  id: "last-activation-ends-turn-after-injury",
  name: "Both Down on the last activation",
  description: "",
  setup: {
    team1Placements: [{ playerIndex: 0, x: 10, y: 5, skills: [SkillType.BLOCK] }],
    team2Placements: [{ playerIndex: 0, x: 11, y: 5 }],
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
    ballPosition: { x: 1, y: 1 },
  },
};

const DiceRoll = z.object({ rollType: z.string() });

const timeline = (events: EmittedEvent[]) =>
  events
    .filter((e) => e.name === "diceRoll" || e.name === "turnEnded")
    .map((e) =>
      e.name === "turnEnded" ? "turn ended" : DiceRoll.parse(e.data).rollType
    );

describe("a Both Down on the turn's last activation", () => {
  it("rolls the armour and the injury before the turn ends", async () => {
    const game = new HeadlessGame({ scenario, seed: BOTH_DOWN_SEED });
    const attacker = fixtureValue(game.ctx.teams[0].players[0]);
    const target = fixtureValue(game.ctx.teams[1].players[0]);
    await game.execute({ type: "declare-action", playerId: attacker.id, action: "block" });
    await game.execute({ type: "block", attackerId: attacker.id, defenderId: target.id });

    const bothDown = await game.execute({ type: "choose-block-result", index: 0 });

    expect(timeline(bothDown.events)).toEqual([
      "Armour Roll (Human Lineman #1)",
      "Injury Roll (Human Lineman #1)",
      "turn ended",
    ]);
    expect(target.status).toBe(PlayerStatus.STUNNED);

    await game.execute({ type: "end-turn" });
    expect(target.status).toBe(PlayerStatus.PRONE);
  });
});
