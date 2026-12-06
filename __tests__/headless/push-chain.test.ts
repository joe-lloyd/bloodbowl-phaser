import { z } from "zod";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GameEventNames } from "../../src/types/events";
import { PlayerStatus } from "../../src/types/Player";
import { type Scenario } from "../../src/types/Scenario";
import { SCENARIOS } from "../../src/data/scenarios";
import {
  type CommandResponse,
  type PendingDecision,
} from "../../src/headless/protocol";
import { PUSH, SEVENS, blockAndPush, forceDice, pitchGame } from "../utils/pitchGame";

const chainScenario = fixtureValue(
  SCENARIOS.find((s) => s.id === "chain-push")
);
const surfScenario = fixtureValue(SCENARIOS.find((s) => s.id === "crowd-surf"));
const grabOpenScenario = fixtureValue(
  SCENARIOS.find((s) => s.id === "chain-push-grab-open")
);
const grabBoxedScenario = fixtureValue(
  SCENARIOS.find((s) => s.id === "chain-push-grab-boxed")
);
const grabSecondLinkScenario = fixtureValue(
  SCENARIOS.find((s) => s.id === "chain-push-grab-second-link")
);

const chainIntoCrowdScenario: Scenario = {
  id: "chain-into-crowd",
  name: "Chain into crowd",
  description: "chained active-team player surfs -> turnover",
  setup: {
    team1Placements: [
      { playerIndex: 0, x: 10, y: 2 },
      { playerIndex: 1, x: 10, y: 0 },
    ],
    team2Placements: [
      { playerIndex: 0, x: 10, y: 1 },
      { playerIndex: 1, x: 9, y: 0 },
      { playerIndex: 2, x: 11, y: 0 },
    ],
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
  },
};

async function blockUntilPush(
  game: HeadlessGame,
  attackerId: string,
  defenderId: string
): Promise<CommandResponse | null> {
  await game.execute({
    type: "declare-action",
    playerId: attackerId,
    action: "block",
  });
  const rolled = await game.execute({ type: "block", attackerId, defenderId });
  const pending = rolled.pendingDecision;
  if (pending?.type !== "block-dice") return null;
  const pushIndex = pending.options.findIndex((o) => o.type === "push");
  if (pushIndex === -1) return null;
  return game.execute({ type: "choose-block-result", index: pushIndex });
}

function expectPushDecision(
  pending: PendingDecision | null
): Extract<PendingDecision, { type: "push-direction" }> {
  expect(pending?.type).toBe("push-direction");
  if (pending?.type !== "push-direction")
    throw new Error("Expected push direction");
  return pending;
}

describe("chain pushes", () => {
  it("resolves a two-link chain with every direction chosen by the blocker", async () => {
    const game = new HeadlessGame({ scenario: chainScenario, seed: 1 });
    const snap = game.snapshot();
    const attacker = fixtureValue(snap.teams[0]).players[0];
    const defender = fixtureValue(snap.teams[1]).players[0];
    const middleMan = fixtureValue(snap.teams[1]).players[2];

    const pushed = fixtureValue(
      await blockUntilPush(
        game,
        fixtureValue(attacker).id,
        fixtureValue(defender).id
      )
    );

    const first = expectPushDecision(pushed.pendingDecision);
    expect(first.defenderId).toBe(fixtureValue(defender).id);
    expect(first.attackerId).toBe(fixtureValue(attacker).id);
    expect(first.options).toEqual(
      expect.arrayContaining([
        { x: 11, y: 4 },
        { x: 11, y: 5 },
        { x: 11, y: 6 },
      ])
    );

    const gated = await game.execute({ type: "end-turn" });
    expect(gated.ok).toBe(false);
    expect(gated.reason).toContain("decision-pending:push-direction");

    const chained = await game.execute({
      type: "choose-push-direction",
      x: 11,
      y: 5,
    });
    const second = expectPushDecision(chained.pendingDecision);
    expect(second.defenderId).toBe(fixtureValue(middleMan).id);
    expect(second.attackerId).toBe(fixtureValue(attacker).id);
    expect(second.options).toEqual(
      expect.arrayContaining([
        { x: 12, y: 4 },
        { x: 12, y: 5 },
        { x: 12, y: 6 },
      ])
    );

    const resolved = await game.execute({
      type: "choose-push-direction",
      x: 12,
      y: 5,
    });
    const moves = resolved.events.filter(
      (e) => e.name === GameEventNames.PlayerMoved
    );
    expect(
      moves.map(
        (e) => z.object({ playerId: z.string() }).parse(e.data).playerId
      )
    ).toEqual([fixtureValue(middleMan).id, fixtureValue(defender).id]);

    const after = resolved.snapshot;
    const find = (id: string) =>
      fixtureValue(
        after.teams.flatMap((t) => t.players).find((p) => p.id === id)
      ).position;
    expect(find(fixtureValue(defender).id)).toEqual({ x: 11, y: 5 });
    expect(find(fixtureValue(middleMan).id)).toEqual({ x: 12, y: 5 });

    expect(resolved.pendingDecision?.type).toBe("follow-up");
    const done = await game.execute({
      type: "choose-follow-up",
      followUp: true,
    });
    expect(done.ok).toBe(true);
    expect(find(fixtureValue(attacker).id)).toEqual({ x: 9, y: 5 });
    const final = game.snapshot();
    const attackerAfter = fixtureValue(
      fixtureValue(final.teams[0]).players.find(
        (p) => p.id === fixtureValue(attacker).id
      )
    );
    expect(attackerAfter.position).toEqual({ x: 10, y: 5 });
  });
});

describe("crowd surf", () => {
  it.each([
    { seed: 1, status: PlayerStatus.RESERVE, ball: { x: 17, y: 7 } },
    { seed: 6, status: PlayerStatus.RESERVE, ball: { x: 5, y: 5 } },
    { seed: 10, status: PlayerStatus.INJURED, ball: { x: 14, y: 4 } },
    { seed: 11, status: PlayerStatus.KO, ball: { x: 10, y: 7 } },
    { seed: 13, status: PlayerStatus.RESERVE, ball: { x: 8, y: 2 } },
  ])(
    "surfs the carrier on seed $seed: injury with no armour roll, throw-in, ball back on pitch",
    async ({ seed, status, ball }) => {
      const game = new HeadlessGame({ scenario: surfScenario, seed });
      const snap = game.snapshot();
      const attacker = fixtureValue(snap.teams[0]).players[0];
      const carrier = fixtureValue(snap.teams[1]).players[0];

      const pushed = fixtureValue(
        await blockUntilPush(
          game,
          fixtureValue(attacker).id,
          fixtureValue(carrier).id
        )
      );

      const decision = expectPushDecision(pushed.pendingDecision);
      expect(decision.options).toEqual([{ x: 11, y: -1 }]);

      const surfed = await game.execute({
        type: "choose-push-direction",
        x: 11,
        y: -1,
      });
      expect(surfed.ok).toBe(true);

      const surfedNames = surfed.events.map((e) => e.name);
      expect(surfedNames).toContain(GameEventNames.PlayerPushedIntoCrowd);
      expect(surfedNames).not.toContain(GameEventNames.DiceRoll);
      expect(surfedNames).not.toContain(GameEventNames.TurnStarted);
      expect(surfed.snapshot.ballPosition).toBeNull();
      expect(surfed.pendingDecision).toEqual({
        type: "follow-up",
        attackerId: fixtureValue(attacker).id,
        targetSquare: { x: 10, y: 0 },
      });
      expect(surfed.snapshot.activeTeamId).toBe(fixtureValue(snap.teams[0]).id);

      const followed = await game.execute({
        type: "choose-follow-up",
        followUp: true,
      });
      expect(followed.ok).toBe(true);
      const names = followed.events.map((e) => e.name);
      expect(names).toContain(GameEventNames.BallThrownIn);
      expect(names).not.toContain(GameEventNames.BallPickup);

      const rolls = followed.events
        .filter((e) => e.name === GameEventNames.DiceRoll)
        .map((e) => z.object({ rollType: z.string() }).parse(e.data).rollType);
      expect(rolls.some((r) => r.includes("Injury by the Crowd"))).toBe(true);
      expect(rolls.some((r) => r.includes("Armour"))).toBe(false);

      const carrierAfter = fixtureValue(
        fixtureValue(followed.snapshot.teams[1]).players.find(
          (p) => p.id === fixtureValue(carrier).id
        )
      );
      expect(carrierAfter.position).toBeNull();
      expect(carrierAfter.status).toBe(status);
      expect(followed.snapshot.ballPosition).toEqual(ball);

      expect(names).not.toContain(GameEventNames.Turnover);
      const attackerAfter = fixtureValue(
        fixtureValue(followed.snapshot.teams[0]).players.find(
          (p) => p.id === fixtureValue(attacker).id
        )
      );
      expect(attackerAfter.position).toEqual({ x: 10, y: 0 });

      expect(names).toContain(GameEventNames.TurnStarted);
      expect(followed.snapshot.activeTeamId).toBe(
        fixtureValue(snap.teams[1]).id
      );
    }
  );

  it("chain-pushing your own player into the crowd is exactly one turnover", async () => {
    const game = new HeadlessGame({
      scenario: chainIntoCrowdScenario,
      seed: 1,
    });
    const snap = game.snapshot();
    const attacker = fixtureValue(snap.teams[0]).players[0];
    const teammate = fixtureValue(snap.teams[0]).players[1];
    const defender = fixtureValue(snap.teams[1]).players[0];

    const pushed = fixtureValue(
      await blockUntilPush(
        game,
        fixtureValue(attacker).id,
        fixtureValue(defender).id
      )
    );

    const first = expectPushDecision(pushed.pendingDecision);
    expect(first.options).toEqual(
      expect.arrayContaining([
        { x: 10, y: 0 },
        { x: 9, y: 0 },
        { x: 11, y: 0 },
      ])
    );

    const chained = await game.execute({
      type: "choose-push-direction",
      x: 10,
      y: 0,
    });
    const second = expectPushDecision(chained.pendingDecision);
    expect(second.defenderId).toBe(fixtureValue(teammate).id);

    for (const o of second.options) {
      expect(o.y).toBe(-1);
    }

    const surfed = await game.execute({
      type: "choose-push-direction",
      x: fixtureValue(second.options[0]).x,
      y: fixtureValue(second.options[0]).y,
    });
    expect(surfed.ok).toBe(true);
    expect(surfed.pendingDecision?.type).toBe("follow-up");
    const followed = await game.execute({
      type: "choose-follow-up",
      followUp: false,
    });

    const names = [...surfed.events, ...followed.events].map((e) => e.name);
    expect(names).toContain(GameEventNames.PlayerPushedIntoCrowd);
    expect(names.filter((n) => n === GameEventNames.Turnover)).toHaveLength(
      1
    );
    expect(
      names.filter((n) => n === GameEventNames.TurnStarted)
    ).toHaveLength(1);

    const after = game.snapshot();
    expect(after.activeTeamId).toBe(fixtureValue(snap.teams[1]).id);
    const teammateAfter = fixtureValue(
      fixtureValue(after.teams[0]).players.find(
        (p) => p.id === fixtureValue(teammate).id
      )
    );
    expect(teammateAfter.position).toBeNull();
    const defenderAfter = fixtureValue(
      fixtureValue(after.teams[1]).players.find(
        (p) => p.id === fixtureValue(defender).id
      )
    );
    expect(defenderAfter.position).toEqual({ x: 10, y: 0 });
  });
});

describe("Grab-assisted push", () => {
  it("chain-push-grab-open: Grab offers the wider square as an open-tier choice", async () => {
    const game = new HeadlessGame({ scenario: grabOpenScenario, seed: 1 });
    const snap = game.snapshot();
    const attacker = fixtureValue(snap.teams[0]).players[0];
    const defender = fixtureValue(snap.teams[1]).players[0];

    const pushed = fixtureValue(
      await blockUntilPush(
        game,
        fixtureValue(attacker).id,
        fixtureValue(defender).id
      )
    );

    const decision = expectPushDecision(pushed.pendingDecision);
    expect(decision.options).toEqual([{ x: 10, y: 4 }]);

    const raw = pushed.events.find(
      (e) => e.name === GameEventNames.UI_SelectPushDirection
    );
    expect(
      z
        .union([
          z.object({ pushTier: z.string().exactOptional() }),
          z.undefined(),
        ])
        .parse(raw?.data)?.pushTier
    ).toBe("open");
  });

  it("chain-push-grab-boxed: a fully boxed-in defender still chains over the normal three squares", async () => {
    const game = new HeadlessGame({ scenario: grabBoxedScenario, seed: 1 });
    const snap = game.snapshot();
    const attacker = fixtureValue(snap.teams[0]).players[0];
    const defender = fixtureValue(snap.teams[1]).players[0];

    const pushed = fixtureValue(
      await blockUntilPush(
        game,
        fixtureValue(attacker).id,
        fixtureValue(defender).id
      )
    );

    const decision = expectPushDecision(pushed.pendingDecision);
    expect(decision.options).toEqual(
      expect.arrayContaining([
        { x: 11, y: 4 },
        { x: 11, y: 5 },
        { x: 11, y: 6 },
      ])
    );
    expect(decision.options).toHaveLength(3);

    const raw = pushed.events.find(
      (e) => e.name === GameEventNames.UI_SelectPushDirection
    );
    expect(
      z
        .union([
          z.object({ pushTier: z.string().exactOptional() }),
          z.undefined(),
        ])
        .parse(raw?.data)?.pushTier
    ).toBe("chain");
  });

  it("chain-push-grab-second-link: a forced second push in the chain ignores Grab", async () => {
    const game = new HeadlessGame({
      scenario: grabSecondLinkScenario,
      seed: 1,
    });
    const snap = game.snapshot();
    const attacker = fixtureValue(snap.teams[0]).players[0];
    const defender = fixtureValue(snap.teams[1]).players[0];
    const secondOccupant = fixtureValue(snap.teams[1]).players[2];

    const pushed = fixtureValue(
      await blockUntilPush(
        game,
        fixtureValue(attacker).id,
        fixtureValue(defender).id
      )
    );

    const first = expectPushDecision(pushed.pendingDecision);
    expect(first.options).toEqual(
      expect.arrayContaining([
        { x: 11, y: 4 },
        { x: 11, y: 5 },
        { x: 11, y: 6 },
      ])
    );
    expect(first.options).toHaveLength(3);
    const firstRaw = pushed.events.find(
      (e) => e.name === GameEventNames.UI_SelectPushDirection
    );
    expect(
      z
        .union([
          z.object({ pushTier: z.string().exactOptional() }),
          z.undefined(),
        ])
        .parse(firstRaw?.data)?.pushTier
    ).toBe("chain");

    const chained = await game.execute({
      type: "choose-push-direction",
      x: 11,
      y: 4,
    });
    const second = expectPushDecision(chained.pendingDecision);
    expect(second.defenderId).toBe(fixtureValue(secondOccupant).id);
    expect(second.attackerId).toBe(fixtureValue(attacker).id);
    expect(second.options).toEqual(
      expect.arrayContaining([
        { x: 12, y: 3 },
        { x: 12, y: 4 },
        { x: 11, y: 3 },
      ])
    );
    expect(second.options).toHaveLength(3);

    const secondRaw = chained.events.find(
      (e) => e.name === GameEventNames.UI_SelectPushDirection
    );
    expect(
      z
        .union([
          z.object({ pushTier: z.string().exactOptional() }),
          z.undefined(),
        ])
        .parse(secondRaw?.data)?.pushTier
    ).toBe("chain");
  });
});

describe("a carrier pushed into the crowd", () => {
  it("asks for the follow-up before the crowd and the throw-in roll", async () => {
    const { game, rolls } = throwInTouchdown();
    const { attacker, response } = await blockAndPush(game, { x: 17, y: -1 });

    expect(response.pendingDecision).toEqual({
      type: "follow-up",
      attackerId: attacker.id,
      targetSquare: { x: 17, y: 0 },
    });
    expect(rolls).toEqual(["Block Roll push"]);
    expect(response.snapshot.phase).toBe(GamePhase.PLAY);

    const followed = await game.execute({ type: "choose-follow-up", followUp: true });

    expect(rolls).toEqual([
      "Block Roll push",
      "Injury by the Crowd (Human Lineman #1) 1,1",
      "Throw-in Direction 6",
      "Throw-in Distance 1",
      "Catch (Human Lineman #2) 6",
    ]);
    expect(followed.events.map((e) => e.name)).toContain(GameEventNames.Touchdown);
    expect(followed.pendingDecision).toBeNull();
  });
});

const CROWD_STUNS = [1, 1];
const THROW_IN_TO_THE_END_ZONE = [6, 1];
const CATCH = 6;

function throwInTouchdown() {
  const { game, rolls } = pitchGame({
    format: SEVENS,
    team1: [
      { playerIndex: 0, x: 17, y: 1 },
      { playerIndex: 1, x: 19, y: 2 },
    ],
    team2: [{ playerIndex: 0, x: 17, y: 0, hasBall: true }],
  });
  forceDice(game.ctx.rng, [PUSH, ...CROWD_STUNS, ...THROW_IN_TO_THE_END_ZONE, CATCH]);
  return { game, rolls };
}

describe("a ball carrier who pushes a defender into the crowd", () => {
  it("keeps the ball after following up", async () => {
    const { game, rolls } = pitchGame({
      format: SEVENS,
      team1: [{ playerIndex: 0, x: 17, y: 1, hasBall: true }],
      team2: [{ playerIndex: 0, x: 17, y: 0 }],
    });
    forceDice(game.ctx.rng, [PUSH, ...CROWD_STUNS]);
    const { attacker } = await blockAndPush(game, { x: 17, y: -1 });

    const followed = await game.execute({ type: "choose-follow-up", followUp: true });

    expect(rolls).toEqual(["Block Roll push", "Injury by the Crowd (Human Lineman #1) 1,1"]);
    expect(followed.snapshot.ballPosition).toEqual({ x: 17, y: 0 });
    expect(attacker.gridPosition).toEqual({ x: 17, y: 0 });
  });
});
