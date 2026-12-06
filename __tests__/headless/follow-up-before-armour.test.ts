import { z } from "zod";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { PlayerStatus } from "../../src/types/Player";
import type { EmittedEvent } from "../../src/headless/protocol";
import { MatchAutosave } from "../../src/game/persistence/MatchAutosave";
import { type MatchSave } from "../../src/headless/serialization";
import { blockAndPush, blockScenario } from "../utils/pitchGame";

const POW_SEED = 150;

const scenario = blockScenario("follow-up-before-armour", "Follow-up before armour", [
  { playerIndex: 0, x: 10, y: 5 },
  { playerIndex: 1, x: 2, y: 12 },
]);

const DiceRoll = z.object({ rollType: z.string() });

const rolls = (events: EmittedEvent[]) =>
  events
    .filter((e) => e.name === "diceRoll")
    .map((e) => DiceRoll.parse(e.data).rollType);

const memoryRepository = (saves: MatchSave[]) => ({
  read: () => saves.at(-1) ?? null,
  write: (save: MatchSave) => {
    saves.push(save);
  },
  clear: () => {
    saves.length = 0;
  },
  describe: () => null,
});

describe("a Pow that pushes the target back", () => {
  it("asks for the follow-up before rolling the target's armour", async () => {
    const game = new HeadlessGame({ scenario, seed: POW_SEED });
    const { attacker, defender: target, response: push } = await blockAndPush(game, { x: 12, y: 5 });
    expect(push.pendingDecision?.type).toBe("follow-up");
    expect(rolls(push.events)).toEqual([]);
    expect(target.status).toBe(PlayerStatus.ACTIVE);

    const answer = await game.execute({ type: "choose-follow-up", followUp: true });
    expect(attacker.gridPosition).toEqual({ x: 11, y: 5 });
    expect(rolls(answer.events)).toEqual([
      "Armour Roll (Human Lineman #1)",
      "Injury Roll (Human Lineman #1)",
    ]);
    expect(target.status).not.toBe(PlayerStatus.ACTIVE);
  });

  it("is not autosaved while the follow-up waits", async () => {
    const game = new HeadlessGame({ scenario, seed: POW_SEED });
    await blockAndPush(game, { x: 12, y: 5 });

    const saves: MatchSave[] = [];
    const autosave = new MatchAutosave(game.ctx.eventBus, game.ctx.gameService, () => game.matchSave(), {
      repository: memoryRepository(saves),
      debounceMs: 10_000,
    });
    expect(await autosave.flushNow()).toBe(false);

    await game.execute({ type: "choose-follow-up", followUp: false });
    expect(await autosave.flushNow()).toBe(true);
    expect(saves).toHaveLength(1);
    autosave.dispose();
  });
});
