import { z } from "zod";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { EmittedEvent } from "../../src/headless/protocol";
import { SCENARIOS } from "../../src/data/scenarios";
import { GameEventNames } from "../../src/types/events";
import { type Scenario } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { PlayerStatus } from "../../src/types/Player";

const scrimmage = fixtureValue(
  SCENARIOS.find((s) => s.id === "basic-scrimmage")
);

const PASS_OUTCOMES = new Set<string>([
  GameEventNames.PassAttempted,
  GameEventNames.PassCompleted,
  GameEventNames.PassFumbled,
]);

const atSquare =
  (square: { x: number; y: number }) =>
  (player: { position?: { x: number; y: number } | null }) =>
    player.position?.x === square.x && player.position.y === square.y;

const isAdjacent =
  (from: { x: number; y: number }) => (to: { x: number; y: number }) =>
    Math.abs(to.x - from.x) <= 1 && Math.abs(to.y - from.y) <= 1;

const diceOf = (events: EmittedEvent[]) =>
  events
    .filter((e) => e.name === GameEventNames.DiceRoll)
    .map((e) => z.object({ description: z.string() }).parse(e.data).description);

describe("HeadlessGame action protocol", () => {
  it("rejects a fractional square without touching state", async () => {
    const game = new HeadlessGame({ scenario: scrimmage, seed: 21 });
    const before = JSON.stringify(game.snapshot());
    const playerId = fixtureValue(game.ctx.teams[0].players[0]).id;

    const response = await game.execute({
      type: "place-player",
      playerId,
      x: 2.5,
      y: 3,
    });
    expect(response.ok).toBe(false);
    expect(response.reason).toContain("whole number");
    expect(JSON.stringify(game.snapshot())).toBe(before);
  });

  it("answers state and legal-actions queries", async () => {
    const game = new HeadlessGame({ scenario: scrimmage, seed: 22 });

    const state = await game.execute({ type: "state" });
    expect(state.ok).toBe(true);
    expect(state.snapshot.ballPosition).toEqual({ x: 5, y: 5 });

    const legal = await game.execute({ type: "legal-actions" });
    expect(legal.ok).toBe(true);
    expect(fixtureValue(legal.legalActions).players.length).toBeGreaterThan(0);

    for (const p of fixtureValue(legal.legalActions).players) {
      expect(p.actions).toContain("move");
    }
  });

  it("runs post-match SPP choices through the deterministic protocol", async () => {
    const game = new HeadlessGame({
      startingPhase: GamePhase.GAME_OVER,
      progressionEnabled: true,
      seed: 24,
    });
    const nominees = game.ctx.teams[0].players.slice(0, 6);
    for (const [index, player] of nominees.entries()) {
      game.ctx.eventBus.emit(GameEventNames.PlayerPlaced, {
        playerId: player.id,
        x: index,
        y: 1,
      });
    }

    const mvp = await game.execute({
      type: "award-mvp",
      teamId: game.ctx.teams[0].id,
      nominatedPlayerIds: nominees.map((player) => player.id),
    });
    expect(mvp.ok).toBe(true);
    const mvpEvent = mvp.events.find(
      (event) => event.name === GameEventNames.MvpAwarded
    );
    const expectedRoll: unknown = expect.any(Number);
    expect(mvpEvent?.data).toMatchObject({
      teamId: game.ctx.teams[0].id,
      roll: expectedRoll,
    });

    const touchdown = await game.execute({
      type: "assign-awarded-touchdown",
      playerId: fixtureValue(nominees[0]).id,
    });
    expect(touchdown.ok).toBe(true);
    expect(
      touchdown.events.some(
        (event) => event.name === GameEventNames.AwardedTouchdownAssigned
      )
    ).toBe(true);

    const summary = game.ctx.matchStats.summary(game.ctx.teams[0].players);
    const recipient = summary.players.find(
      (entry) => entry.playerId === fixtureValue(nominees[0]).id
    );

    expect(recipient?.touchdowns).toBe(0);
    expect(recipient?.awardedTouchdownSpp).toBe(1);
    expect(
      summary.players.reduce((total, entry) => total + entry.mvps, 0)
    ).toBe(1);
  });

  it("enumerated moves execute successfully (enumerate→execute consistency)", async () => {
    const game = new HeadlessGame({ scenario: scrimmage, seed: 23 });

    const legal = await game.execute({ type: "legal-actions" });
    const someone = fixtureValue(legal.legalActions).players[0];

    const detailed = await game.execute({
      type: "legal-actions",
      playerId: fixtureValue(someone).playerId,
    });
    const withTargets = fixtureValue(
      fixtureValue(detailed.legalActions).players.find(
        (p) => p.playerId === fixtureValue(someone).playerId
      )
    );
    expect(fixtureValue(withTargets.moveTargets).length).toBeGreaterThan(0);

    const declared = await game.execute({
      type: "declare-action",
      playerId: fixtureValue(someone).playerId,
      action: "move",
    });
    expect(declared.ok).toBe(true);

    const start = fixtureValue(
      fixtureValue(
        game
          .snapshot()
          .teams.flatMap((t) => t.players)
          .find((p) => p.id === fixtureValue(someone).playerId)
      ).position
    );
    const adjacent = fixtureValue(
      fixtureValue(withTargets.moveTargets).find(isAdjacent(start))
    );

    const moved = await game.execute({
      type: "move",
      playerId: fixtureValue(someone).playerId,
      path: [adjacent],
    });
    expect(moved.ok).toBe(true);
    const after = fixtureValue(
      moved.snapshot.teams
        .flatMap((t) => t.players)
        .find((p) => p.id === fixtureValue(someone).playerId)
    );
    expect(after.position).toEqual(adjacent);
  });

  it("runs the block decision chain via pendingDecision", async () => {
    const game = new HeadlessGame({ scenario: scrimmage, seed: 24 });
    const snapshot = game.snapshot();
    const team1Id = fixtureValue(snapshot.teams[0]).id;
    const attacker = fixtureValue(
      fixtureValue(snapshot.teams[0]).players.find(atSquare({ x: 9, y: 5 }))
    );
    const defender = fixtureValue(
      fixtureValue(snapshot.teams[1]).players.find(atSquare({ x: 10, y: 5 }))
    );
    expect(snapshot.activeTeamId).toBe(team1Id);

    await game.execute({
      type: "declare-action",
      playerId: attacker.id,
      action: "block",
    });

    const rolled = await game.execute({
      type: "block",
      attackerId: attacker.id,
      defenderId: defender.id,
    });
    expect(rolled.ok).toBe(true);
    expect(rolled.pendingDecision).toMatchObject({
      type: "block-dice",
      options: [{ type: "both-down" }],
    });
    expect(
      rolled.events.some((e) => e.name === GameEventNames.BlockDiceRolled)
    ).toBe(true);

    const gated = await game.execute({ type: "end-turn" });
    expect(gated.ok).toBe(false);
    expect(gated.reason).toContain("decision-pending");

    const response = await game.execute({
      type: "choose-block-result",
      index: 0,
    });
    expect(response.ok).toBe(true);
    expect(response.pendingDecision).toBeNull();
    expect(response.snapshot.activeTeamId).toBe(game.ctx.teams[1].id);
  });

  it("rejects decision replies when nothing is pending", async () => {
    const game = new HeadlessGame({ scenario: scrimmage, seed: 25 });
    const reply = await game.execute({
      type: "choose-block-result",
      index: 0,
    });
    expect(reply.ok).toBe(false);
    expect(reply.reason).toContain("no-decision-pending");
  });

  it("executes a pass through the protocol", async () => {
    const passScenario: Scenario = {
      id: "pass-test",
      name: "Pass test",
      description: "thrower with ball passes to a teammate",
      setup: {
        team1Placements: [
          { playerIndex: 0, x: 5, y: 5 },
          { playerIndex: 1, x: 8, y: 5 },
        ],
        team2Placements: [{ playerIndex: 0, x: 15, y: 5 }],
        activeTeam: "team1",
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        ballPosition: { x: 5, y: 5 },
      },
    };

    const game = new HeadlessGame({ scenario: passScenario, seed: 1 });
    const thrower = fixtureValue(game.snapshot().teams[0]).players[0];

    await game.execute({
      type: "declare-action",
      playerId: fixtureValue(thrower).id,
      action: "pass",
    });
    const response = await game.execute({
      type: "pass",
      playerId: fixtureValue(thrower).id,
      x: 8,
      y: 5,
    });
    expect(response.ok).toBe(true);
    expect(
      response.events.map((e) => e.name).filter((name) => PASS_OUTCOMES.has(name))
    ).toEqual([GameEventNames.PassAttempted, GameEventNames.PassFumbled]);
  });

  it("executes a foul with armour roll through the protocol", async () => {
    const foulScenario: Scenario = {
      id: "foul-test",
      name: "Foul test",
      description: "fouler stands over a prone opponent",
      setup: {
        team1Placements: [{ playerIndex: 0, x: 9, y: 5 }],
        team2Placements: [
          { playerIndex: 0, x: 10, y: 5, status: PlayerStatus.PRONE },
        ],
        activeTeam: "team1",
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
      },
    };

    const game = new HeadlessGame({ scenario: foulScenario, seed: 8 });
    const snapshot = game.snapshot();
    const fouler = fixtureValue(snapshot.teams[0]).players[0];

    const legal = await game.execute({
      type: "legal-actions",
      playerId: fixtureValue(fouler).id,
    });
    const entry = fixtureValue(
      fixtureValue(legal.legalActions).players.find(
        (p) => p.playerId === fixtureValue(fouler).id
      )
    );
    expect(entry.actions).toContain("foul");
    expect(entry.foulTargets).toContain(
      fixtureValue(fixtureValue(snapshot.teams[1]).players[0]).id
    );

    await game.execute({
      type: "declare-action",
      playerId: fixtureValue(fouler).id,
      action: "foul",
    });
    const response = await game.execute({
      type: "foul",
      playerId: fixtureValue(fouler).id,
      x: 10,
      y: 5,
    });
    expect(response.ok).toBe(true);
    expect(diceOf(response.events)).toEqual([
      "Foul Armour Roll (Human Lineman #1): 1 + 4 = 5 (AV 9+)",
    ]);
    expect(fixtureValue(game.ctx.teams[1].players[0]).status).toBe(
      PlayerStatus.PRONE
    );
  });

  it("reports a turnover with reason when a pickup fails", async () => {
    const game = new HeadlessGame({ scenario: scrimmage, seed: 1 });
    const mover = fixtureValue(
      fixtureValue(game.snapshot().teams[0]).players.find(atSquare({ x: 9, y: 5 }))
    );

    await game.execute({
      type: "declare-action",
      playerId: mover.id,
      action: "move",
    });
    const moved = await game.execute({
      type: "move",
      playerId: mover.id,
      path: [
        { x: 8, y: 5 },
        { x: 7, y: 5 },
        { x: 6, y: 5 },
        { x: 5, y: 5 },
      ],
    });
    expect(moved.ok).toBe(true);
    expect(
      moved.events.filter((e) => e.name === "ui:turnover").map((e) => e.data)
    ).toEqual([
      {
        teamId: "team1",
        reason: "Failed Pickup",
        playerName: "Human Lineman #1",
      },
    ]);
    expect(moved.snapshot.activeTeamId).toBe(game.ctx.teams[1].id);
  });
});
