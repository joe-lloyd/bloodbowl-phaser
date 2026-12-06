import { freshSpend } from "../../src/game/rules/turnSpend";
import { z } from "zod";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { EmittedEvent } from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GameEventNames } from "../../src/types/events";
import { type Scenario } from "../../src/types/Scenario";
import { PlayerCondition, PlayerStatus, type Player } from "../../src/types/Player";
import { deserializeGameState } from "../../src/headless/serialization";
import { forceDice } from "../utils/test-helpers";

const KO_RECOVERY_SEED = 1;
const CATCH_TOUCHDOWN_SEED = 5;

const tdScenario: Scenario = {
  id: "td-drive-reset",
  name: "TD drive reset",
  description: "carrier walks into the end zone",
  setup: {
    team1Placements: [
      { playerIndex: 0, x: 17, y: 5 },
      { playerIndex: 1, x: 15, y: 3 },
    ],
    team2Placements: [
      { playerIndex: 0, x: 13, y: 9 },
      { playerIndex: 1, x: 14, y: 2, status: PlayerStatus.STUNNED },
    ],
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
    ballPosition: { x: 17, y: 5 },
  },
};

const KORecoveryRoll = z.object({
  playerId: z.string(),
  roll: z.number(),
  recovered: z.boolean(),
});

const koRecoveryRolls = (events: EmittedEvent[]) =>
  events
    .filter((e) => e.name === GameEventNames.KORecoveryRolled)
    .map((e) => KORecoveryRoll.parse(e.data));

const driveEndReasons = (events: EmittedEvent[]) =>
  events
    .filter((e) => e.name === GameEventNames.DriveEnded)
    .map((e) => z.object({ reason: z.string() }).parse(e.data).reason);

const conditionsOf = (player: Player) => player.conditions ?? [];

const statusAfterKoRecovery = (
  recovered: Map<string, boolean>,
  playerId: string
) => (recovered.get(playerId) ? PlayerStatus.RESERVE : PlayerStatus.KO);

async function scoreTouchdown(game: HeadlessGame) {
  const carrier = fixtureValue(game.snapshot().teams[0]).players[0];
  await game.execute({
    type: "declare-action",
    playerId: fixtureValue(carrier).id,
    action: "move",
  });
  return game.execute({
    type: "move",
    playerId: fixtureValue(carrier).id,
    path: [
      { x: 18, y: 5 },
      { x: 19, y: 5 },
    ],
  });
}

async function placeTeam(game: HeadlessGame, teamId: string): Promise<void> {
  const zone = fixtureValue(game.ctx.gameService.getSetupZone(teamId));
  const snap = game.snapshot();
  const team = fixtureValue(snap.teams.find((t) => t.id === teamId));
  const eligible = team.players.filter(
    (p) => p.status === "Active" || p.status === "Reserve"
  );
  const toPlace = eligible.filter((p) => !p.position).slice(0, 7);
  const occupied = new Set(
    snap.teams
      .flatMap((t) => t.players)
      .filter((p) => p.position)
      .map(
        (p) =>
          `${String(fixtureValue(p.position).x)},${String(fixtureValue(p.position).y)}`
      )
  );
  const isTeam1 = teamId === fixtureValue(snap.teams[0]).id;
  const lineX = isTeam1 ? zone.maxX : zone.minX;
  let placed = 0;
  outer: for (
    let x = lineX;
    x >= zone.minX && x <= zone.maxX;
    x += isTeam1 ? -1 : 1
  ) {
    for (let y = 2; y <= 8; y++) {
      if (placed >= toPlace.length) break outer;
      if (occupied.has(`${String(x)},${String(y)}`)) continue;
      const r = await game.execute({
        type: "place-player",
        playerId: fixtureValue(toPlace[placed]).id,
        x,
        y,
      });
      if (!r.ok) {
        continue;
      }

      occupied.add(`${String(x)},${String(y)}`);
      placed++;
    }
  }
}

const endTurns = async (game: HeadlessGame, turns: number) => {
  for (let turn = 0; turn < turns; turn++)
    await game.execute({ type: "end-turn" });
};

const DRIVE_ENDS = [
  {
    name: "the active team scores",
    prepare: () => Promise.resolve(),
    end: scoreTouchdown,
  },
  {
    name: "the other team scores",
    prepare: () => Promise.resolve(),
    end: async (game: HeadlessGame) => {
      const { gameService } = game.ctx;
      const [, team2] = game.ctx.teams;
      gameService.addTouchdown(fixtureValue(team2.players[0]).id);
      await gameService.getFlowContext().flowManager.whenIdle();
    },
  },
  {
    name: "half-time",
    prepare: async (game: HeadlessGame) => {
      game.ctx.gameService.startGame(game.ctx.teams[0].id);
      await endTurns(game, 11);
    },
    end: (game: HeadlessGame) => endTurns(game, 1),
  },
  {
    name: "extra time",
    prepare: async (game: HeadlessGame) => {
      game.ctx.gameService.getState().knockout = true;
      game.ctx.gameService.getState().turn.isHalf2 = true;
      game.ctx.gameService.startGame(game.ctx.teams[0].id);
      await endTurns(game, 11);
    },
    end: (game: HeadlessGame) => endTurns(game, 1),
  },
];

describe("drive reset", () => {
  it.each(DRIVE_ENDS)(
    "resets every player and the whole turn when $name",
    async ({ prepare, end }) => {
      const game = new HeadlessGame({ scenario: tdScenario, seed: 3 });
      const { gameService } = game.ctx;
      const [team1, team2] = game.ctx.teams;
      await prepare(game);
      const state = gameService.getState();
      for (const [index, team] of [team1, team2].entries()) {
        const [, prone, stunned, knockedOut, casualty, sentOff] =
          team.players;
        Object.assign(fixtureValue(prone), {
          status: PlayerStatus.PRONE,
          gridPosition: { x: 3 + index, y: 1 },
          hasActed: true,
        });
        Object.assign(fixtureValue(stunned), {
          status: PlayerStatus.STUNNED,
          gridPosition: { x: 3 + index, y: 2 },
          hasActed: true,
          conditions: [{ type: PlayerCondition.DISTRACTED }],
        });
        for (const [player, status] of [
          [knockedOut, PlayerStatus.KO],
          [casualty, PlayerStatus.INJURED],
          [sentOff, PlayerStatus.REMOVED],
        ] as const) {
          fixtureValue(player).status = status;
          delete fixtureValue(player).gridPosition;
        }
        for (const player of team.players.slice(1, 3)) {
          state.turn.activatedPlayerIds.add(player.id);
          state.turn.movementUsed.set(player.id, 3);
        }
      }
      state.turn.spend = {
        ...freshSpend(),
        blitzed: [team2.id],
        fouled: [team2.id],
        passes: 0,
        handOffs: 0,
      };
      state.turnUsage = { turn: "h1", teams: [team1.id], once: [], uses: {} };

      const recovered = new Map<string, boolean>();
      game.ctx.eventBus.on(GameEventNames.KORecoveryRolled, (roll) => {
        recovered.set(roll.playerId, roll.recovered);
      });
      await end(game);

      expect(state.phase).not.toBe(GamePhase.PLAY);
      expect(recovered.size).toBe(2);
      for (const player of [...team1.players, ...team2.players]) {
        expect(player.gridPosition).toBeUndefined();
        expect(player.hasActed).toBe(false);
        expect(conditionsOf(player)).toEqual([]);
      }
      for (const team of [team1, team2]) {
        const statuses = team.players.map((player) => player.status);
        expect(statuses.slice(3, 6)).toEqual([
          statusAfterKoRecovery(recovered, fixtureValue(team.players[3]).id),
          PlayerStatus.INJURED,
          PlayerStatus.REMOVED,
        ]);
        expect(new Set([...statuses.slice(0, 3), ...statuses.slice(6)])).toEqual(
          new Set([PlayerStatus.RESERVE])
        );
      }
      for (const turn of [
        state.turn,
        deserializeGameState(game.snapshot()).turn,
      ]) {
        expect(turn.activatedPlayerIds.size).toBe(0);
        expect(turn.movementUsed.size).toBe(0);
        expect(turn.spend).toEqual(freshSpend());
      }
      expect(state.turnUsage).toBeUndefined();
      expect(state.activePlayer).toBeNull();
    }
  );

  it("clears the pitch after a touchdown: dugouts, no ball, placements reset", async () => {
    const game = new HeadlessGame({ scenario: tdScenario, seed: 3 });
    const response = await scoreTouchdown(game);
    expect(response.ok).toBe(true);

    const snap = response.snapshot;
    const everyone = snap.teams.flatMap((t) => t.players);
    expect(everyone.every((p) => p.position === null)).toBe(true);
    expect(snap.ballPosition).toBeNull();
    expect(new Set(everyone.map((p) => p.status))).toEqual(
      new Set([PlayerStatus.RESERVE])
    );

    expect(
      game.ctx.gameService.isSetupComplete(fixtureValue(snap.teams[0]).id)
    ).toBe(false);
  });

  it("rolls KO recovery per player: a roll of 4+ returns to Reserve, anything less stays KO", async () => {
    const game = new HeadlessGame({
      scenario: tdScenario,
      seed: KO_RECOVERY_SEED,
    });

    fixtureValue(game.ctx.teams[0].players[3]).status = PlayerStatus.KO;
    fixtureValue(game.ctx.teams[1].players[3]).status = PlayerStatus.KO;

    const response = await scoreTouchdown(game);

    expect(koRecoveryRolls(response.events)).toEqual([
      { playerId: "team1-player-4", roll: 4, recovered: true },
      { playerId: "team2-player-4", roll: 1, recovered: false },
    ]);
    expect(
      fixtureValue(game.ctx.gameService.getPlayerById("team1-player-4")).status
    ).toBe(PlayerStatus.RESERVE);
    expect(
      fixtureValue(game.ctx.gameService.getPlayerById("team2-player-4")).status
    ).toBe(PlayerStatus.KO);
  });

  it("scoring team kicks the next drive, with no coin flip", async () => {
    const game = new HeadlessGame({ scenario: tdScenario, seed: 4 });
    const scorerTeamId = fixtureValue(game.snapshot().teams[0]).id;
    const response = await scoreTouchdown(game);

    expect(response.snapshot.phase).toBe(GamePhase.SETUP);
    expect(response.snapshot.subPhase).toBe(SubPhase.SETUP_KICKING);
    expect(response.snapshot.activeTeamId).toBe(scorerTeamId);
    expect(driveEndReasons(response.events)).toContain("touchdown");

    const flip = await game.execute({ type: "coin-flip" });
    expect(flip.ok).toBe(false);
    expect(flip.reason).toContain("coin-flip-only-before-first-drive");
  });

  it("scores a touchdown on a catch made in the end zone", async () => {
    const catchScenario: Scenario = {
      id: "td-catch",
      name: "TD catch",
      description: "receiver standing in the end zone catches a pass",
      setup: {
        team1Placements: [
          { playerIndex: 0, x: 15, y: 5 },
          { playerIndex: 1, x: 19, y: 5 },
        ],
        team2Placements: [{ playerIndex: 0, x: 10, y: 9 }],
        activeTeam: "team1",
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        ballPosition: { x: 15, y: 5 },
      },
    };

    const game = new HeadlessGame({
      scenario: catchScenario,
      seed: CATCH_TOUCHDOWN_SEED,
    });
    const thrower = fixtureValue(game.snapshot().teams[0]).players[0];

    await game.execute({
      type: "declare-action",
      playerId: fixtureValue(thrower).id,
      action: "pass",
    });
    const response = await game.execute({
      type: "pass",
      playerId: fixtureValue(thrower).id,
      x: 19,
      y: 5,
    });

    expect(response.ok).toBe(true);
    expect(
      response.events
        .filter((e) => e.name === GameEventNames.UI_Notification)
        .map((e) => e.data)
    ).toContain("Catch Successful!");
    expect(response.events.map((e) => e.name)).toContain(
      GameEventNames.Touchdown
    );
    expect(
      response.snapshot.score[fixtureValue(game.snapshot().teams[0]).id]
    ).toBe(1);
    expect(response.snapshot.phase).toBe(GamePhase.SETUP);
  });

  it("leaves the ball interactable where it lands after the second-half kickoff", async () => {
    const game = new HeadlessGame({ scenario: tdScenario, seed: 5 });
    const [team1Id, team2Id] = game.snapshot().teams.map((t) => t.id);

    game.ctx.gameService.startGame(fixtureValue(team1Id));
    for (let i = 0; i < 12; i++) await game.execute({ type: "end-turn" });

    let snap = game.snapshot();
    expect(snap.phase).toBe(GamePhase.SETUP);
    expect(snap.turn.isHalf2).toBe(true);

    await placeTeam(game, fixtureValue(snap.activeTeamId));
    await game.execute({
      type: "confirm-setup",
      teamId: fixtureValue(snap.activeTeamId),
    });
    snap = game.snapshot();
    await placeTeam(game, fixtureValue(snap.activeTeamId));
    await game.execute({
      type: "confirm-setup",
      teamId: fixtureValue(snap.activeTeamId),
    });
    snap = game.snapshot();
    expect(snap.phase).toBe(GamePhase.KICKOFF);

    forceDice(game.ctx.rng, [6, 5, 6, 1, 1]);
    const kicker = fixtureValue(
      fixtureValue(snap.teams.find((t) => t.id === team2Id)).players.find(
        (p) => p.position
      )
    );
    const kicked = await game.execute({
      type: "kick-ball",
      playerId: kicker.id,
      x: 10,
      y: 4,
    });
    expect(kicked.ok).toBe(true);

    snap = game.snapshot();
    expect(snap.phase).toBe(GamePhase.PLAY);

    expect(snap.ballPosition).not.toBeNull();
    expect(game.ctx.gameService.isTouchbackPending()).toBe(false);

    const legal = await game.execute({ type: "legal-actions" });
    const movers = fixtureValue(legal.legalActions).players.filter((p) =>
      p.actions.includes("move")
    );
    expect(movers.length).toBeGreaterThan(0);
  });

  it("halftime swaps the kicking team, resets turns, and clears the pitch", async () => {
    const game = new HeadlessGame({ scenario: tdScenario, seed: 5 });
    const [team1Id, team2Id] = game.snapshot().teams.map((t) => t.id);

    game.ctx.gameService.startGame(fixtureValue(team1Id));

    let halftimeResponse;
    for (let i = 0; i < 12; i++) {
      halftimeResponse = await game.execute({ type: "end-turn" });
    }

    const response = fixtureValue(halftimeResponse);
    const snap = response.snapshot;
    expect(snap.phase).toBe(GamePhase.SETUP);
    expect(snap.subPhase).toBe(SubPhase.SETUP_KICKING);

    expect(snap.activeTeamId).toBe(team2Id);
    expect(snap.turn.isHalf2).toBe(true);
    expect(driveEndReasons(response.events)).toContain("halftime");

    expect(
      snap.teams.flatMap((t) => t.players).every((p) => p.position === null)
    ).toBe(true);
    expect(snap.ballPosition).toBeNull();
  });
});
