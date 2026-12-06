import { z } from "zod";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type Scenario } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { PlayerStatus } from "../../src/types/Player";
import type { EmittedEvent } from "../../src/headless/protocol";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { MatchAutosave } from "../../src/game/persistence/MatchAutosave";
import { type MatchSave } from "../../src/headless/serialization";

const POW_SEED = 150;

const scenario: Scenario = {
  id: "follow-up-before-armour",
  name: "Follow-up before armour",
  description: "",
  setup: {
    team1Placements: [
      { playerIndex: 0, x: 10, y: 5 },
      { playerIndex: 1, x: 2, y: 12 },
    ],
    team2Placements: [{ playerIndex: 0, x: 11, y: 5 }],
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
    ballPosition: { x: 1, y: 1 },
  },
};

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
    const attacker = fixtureValue(game.ctx.teams[0].players[0]);
    const target = fixtureValue(game.ctx.teams[1].players[0]);
    await game.execute({ type: "declare-action", playerId: attacker.id, action: "block" });
    await game.execute({ type: "block", attackerId: attacker.id, defenderId: target.id });
    await game.execute({ type: "choose-block-result", index: 0 });

    const push = await game.execute({ type: "choose-push-direction", x: 12, y: 5 });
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
    const attacker = fixtureValue(game.ctx.teams[0].players[0]);
    const target = fixtureValue(game.ctx.teams[1].players[0]);
    await game.execute({ type: "declare-action", playerId: attacker.id, action: "block" });
    await game.execute({ type: "block", attackerId: attacker.id, defenderId: target.id });
    await game.execute({ type: "choose-block-result", index: 0 });
    await game.execute({ type: "choose-push-direction", x: 12, y: 5 });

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
