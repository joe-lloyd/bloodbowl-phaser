import { z } from "zod";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { PlayerStatus } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import type { EmittedEvent } from "../../src/headless/protocol";
import { blockScenario, declareFirstBlock } from "../utils/pitchGame";

const BOTH_DOWN_SEED = 99;

const scenario = blockScenario("last-activation-ends-turn-after-injury", "Both Down on the last activation", [
  { playerIndex: 0, x: 10, y: 5, skills: [SkillType.BLOCK] },
]);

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
    const { defender: target } = await declareFirstBlock(game);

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
