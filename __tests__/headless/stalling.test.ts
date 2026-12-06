import { z } from "zod";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type PlayerPlacement, type Scenario } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { PlayerStatus } from "../../src/types/Player";
import { RosterName } from "../../src/types/Team";
import { type ActionType } from "../../src/types/events";
import { SkillType } from "../../src/types/Skills";
import { nativeFixtures } from "../../src/testing/fixtures/rosterFixtures";
import { forceDice } from "../utils/test-helpers";
import { declareMove } from "../utils/turnActions";

function scenario(opts: {
  turn?: number;
  carrier?: Partial<PlayerPlacement>;
  team1Roster?: RosterName;
  team2Placements?: PlayerPlacement[];
  activeTeam?: "team1" | "team2";
}): Scenario {
  return {
    id: "stalling",
    name: "Stalling",
    description: "",
    setup: {
      ...(opts.team1Roster !== undefined && { team1Roster: opts.team1Roster }),
      team1Placements: [
        {
          playerIndex: 0,
          x: 15,
          y: 5,
          ...(opts.activeTeam !== "team2" && { hasBall: true as const }),
          ...opts.carrier,
        },
        { playerIndex: 1, x: 14, y: 5 },

        { playerIndex: 2, x: 2, y: 9 },
      ],
      team2Placements: opts.team2Placements ?? [{ playerIndex: 0, x: 2, y: 1 }],
      activeTeam: opts.activeTeam ?? "team1",
      turn: opts.turn ?? 1,
      phase: GamePhase.PLAY,
      subPhase: SubPhase.TURN_RECEIVING,
    },
  };
}

const crowdRolls = (events: { name: string; data?: unknown }[]): string[] =>
  events
    .filter((e) => e.name === "diceRoll")
    .map((e) => z.object({ description: z.string() }).parse(e.data).description)
    .filter((d) => d.startsWith("Crowd Takes Action"));

const TURN_SIX_HIT_SEED = 4;
const TURN_SIX_MISS_SEED = 7;

function grailKnightGame() {
  const slot = fixtureValue(
    nativeFixtures(SkillType.STEADY_FOOTING).find(
      (slot) => slot.positionName === "Grail Knight"
    )
  );
  const game = new HeadlessGame({
    seed: 1,
    scenario: scenario({
      turn: 1,
      team1Roster: slot.roster,
      carrier: { playerIndex: slot.playerIndex },
    }),
  });
  const carrier = fixtureValue(game.ctx.teams[0].players[slot.playerIndex]);
  return { game, carrier };
}

async function declareAndEnd(game: HeadlessGame, action: ActionType) {
  const id = fixtureValue(game.ctx.teams[0].players[0]).id;
  const declared = await game.execute({
    type: "declare-action",
    playerId: id,
    action,
  });
  expect(declared.ok).toBe(true);
  return game.execute({ type: "end-activation", playerId: id });
}

async function declareMoveAndEnd(game: HeadlessGame, playerId: string) {
  await game.execute({ type: "declare-action", playerId, action: "move" });
  return game.execute({ type: "end-activation", playerId });
}

async function endActivationRollsCrowd(game: HeadlessGame, playerId: string) {
  const response = await game.execute({ type: "end-activation", playerId });
  expect(crowdRolls(response.events)).toHaveLength(1);
  return response;
}

async function carrierStepsUp(game: HeadlessGame) {
  const carrier = game.ctx.teams[0].players[0];
  await declareMove(game, fixtureValue(carrier).id, [{ x: 15, y: 4 }]);
  return carrier;
}

describe("Stalling: the Crowd Takes Action", () => {
  it("native Steady Footing prevents the crowd knockdown and Turnover", async () => {
    const { game, carrier } = grailKnightGame();
    forceDice(game.ctx.rng, [4, 6]);
    const response = await declareMoveAndEnd(game, fixtureValue(carrier).id);

    expect(crowdRolls(response.events)).toHaveLength(1);
    const expectedData: unknown = expect.objectContaining({
      description: `Steady Footing (${fixtureValue(carrier).playerName}): 6, needs 6+`,
    });
    expect(response.events).toContainEqual(
      expect.objectContaining({ name: "diceRoll", data: expectedData })
    );
    expect(fixtureValue(carrier).status).toBe(PlayerStatus.ACTIVE);
    expect(response.snapshot.activeTeamId).toBe(game.ctx.teams[0].id);
    expect(response.snapshot.ballPosition).toEqual({ x: 15, y: 5 });
    const eventNames = response.events.map((e) => e.name);
    expect(eventNames).not.toContain("turnover");
    expect(eventNames).not.toContain("playerKnockedDown");
    expect(game.ctx.gameService.hasPlayerActed(fixtureValue(carrier).id)).toBe(
      true
    );
  });

  it("native Steady Footing fails to prevent the crowd knockdown and Turnover", async () => {
    const { game, carrier } = grailKnightGame();
    const response = await declareMoveAndEnd(game, fixtureValue(carrier).id);

    expect(crowdRolls(response.events)).toHaveLength(1);
    const expectedData: unknown = expect.objectContaining({
      description: `Steady Footing (${fixtureValue(carrier).playerName}): 1, needs 6+`,
    });
    expect(response.events).toContainEqual(
      expect.objectContaining({ name: "diceRoll", data: expectedData })
    );
    expect(fixtureValue(carrier).status).not.toBe(PlayerStatus.ACTIVE);
    expect(response.snapshot.activeTeamId).toBe(game.ctx.teams[1].id);
  });

  it("on Turn 1 the crowd always hits: Knocked Down and a Turnover", async () => {
    const game = new HeadlessGame({ scenario: scenario({}), seed: 1 });
    const carrier = game.ctx.teams[0].players[0];
    const response = await declareAndEnd(game, "move");

    expect(crowdRolls(response.events)).toHaveLength(1);
    expect(fixtureValue(carrier).status).not.toBe(PlayerStatus.ACTIVE);
    expect(response.snapshot.activeTeamId).toBe(game.ctx.teams[1].id);
    expect(response.snapshot.stallingPlayerIds).toEqual([
      fixtureValue(carrier).id,
    ]);
  });

  it("on Turn 6 a crowd 6 knocks the player down and turns it over", async () => {
    const game = new HeadlessGame({
      scenario: scenario({ turn: 6 }),
      seed: TURN_SIX_HIT_SEED,
    });
    const carrier = game.ctx.teams[0].players[0];
    const response = await declareAndEnd(game, "move");

    expect(crowdRolls(response.events)).toEqual([
      "Crowd Takes Action (Human Lineman #1): 6",
    ]);
    expect(response.snapshot.stallingPlayerIds).toEqual([
      fixtureValue(carrier).id,
    ]);
    expect(fixtureValue(carrier).status).toBe(PlayerStatus.PRONE);
    expect(response.snapshot.activeTeamId).toBe(game.ctx.teams[1].id);
  });

  it("on Turn 6 a crowd roll short of 6 leaves the player up, still Stalling", async () => {
    const game = new HeadlessGame({
      scenario: scenario({ turn: 6 }),
      seed: TURN_SIX_MISS_SEED,
    });
    const carrier = game.ctx.teams[0].players[0];
    const response = await declareAndEnd(game, "move");

    expect(crowdRolls(response.events)).toEqual([
      "Crowd Takes Action (Human Lineman #1): 1",
    ]);
    expect(response.snapshot.stallingPlayerIds).toEqual([
      fixtureValue(carrier).id,
    ]);
    expect(fixtureValue(carrier).status).toBe(PlayerStatus.ACTIVE);
    expect(game.ctx.gameService.getState().balls[0].at).toEqual({
      x: 15,
      y: 5,
    });
    expect(response.snapshot.activeTeamId).toBe(game.ctx.teams[0].id);
  });

  it("rolls when the player Forgoes their activation", async () => {
    const game = new HeadlessGame({ scenario: scenario({}), seed: 1 });
    const carrier = game.ctx.teams[0].players[0];
    const carrierId = fixtureValue(carrier).id;
    const response = await endActivationRollsCrowd(game, carrierId);
    expect(response.snapshot.stallingPlayerIds).toEqual([carrierId]);
  });

  it("does not roll when the turn ends before the player is activated", async () => {
    const game = new HeadlessGame({ scenario: scenario({}), seed: 1 });
    const response = await game.execute({ type: "end-turn" });
    expect(crowdRolls(response.events)).toEqual([]);
    expect(response.snapshot.stallingPlayerIds).toBeUndefined();
  });

  it("is not Stalling when scoring would need a Dodge", async () => {
    const game = new HeadlessGame({
      scenario: scenario({
        team2Placements: [{ playerIndex: 0, x: 16, y: 6 }],
      }),
      seed: 1,
    });
    const response = await declareAndEnd(game, "move");
    expect(crowdRolls(response.events)).toEqual([]);
    expect(response.snapshot.stallingPlayerIds).toBeUndefined();
  });

  it.each([
    { squares: 6, x: 13, rolls: 1 },
    { squares: 7, x: 12, rolls: 0 },
  ])("a MA 6 carrier $squares squares from the End Zone draws $rolls crowd rolls", async ({ x, rolls }) => {
    const game = new HeadlessGame({
      scenario: scenario({ carrier: { x, y: 5 } }),
      seed: 1,
    });

    const response = await declareAndEnd(game, "move");
    expect(crowdRolls(response.events)).toHaveLength(rolls);
  });

  it("is Stalling for the team scoring toward the other End Zone", async () => {
    const game = new HeadlessGame({
      scenario: scenario({
        activeTeam: "team2",
        team2Placements: [{ playerIndex: 0, x: 4, y: 5, hasBall: true }],
      }),
      seed: 1,
    });
    const carrierId = fixtureValue(game.ctx.teams[1].players[0]).id;
    const response = await endActivationRollsCrowd(game, carrierId);
    expect(response.snapshot.stallingPlayerIds).toEqual([carrierId]);
  });

  it("is not Stalling for a player who must roll when activated", async () => {
    const game = new HeadlessGame({
      scenario: scenario({
        team1Roster: RosterName.GOBLIN,
        carrier: { x: 16, y: 5 },
      }),
      seed: 1,
    });
    const troll = game.ctx.teams[0].players[0];
    const response = await game.execute({
      type: "end-activation",
      playerId: fixtureValue(troll).id,
    });
    expect(crowdRolls(response.events)).toEqual([]);
  });

  it("is not Stalling after a Hand-off gets rid of the ball", async () => {
    const game = new HeadlessGame({ scenario: scenario({}), seed: 1 });
    const [carrier, mate] = game.ctx.teams[0].players;
    await game.execute({
      type: "declare-action",
      playerId: fixtureValue(carrier).id,
      action: "handoff",
    });
    const response = await game.execute({
      type: "handoff",
      playerId: fixtureValue(carrier).id,
      targetId: fixtureValue(mate).id,
    });
    expect(crowdRolls(response.events)).toEqual([]);
    expect(response.snapshot.stallingPlayerIds).toBeUndefined();
  });

  it("is Stalling when a Pass Action ends still holding the ball", async () => {
    const game = new HeadlessGame({ scenario: scenario({}), seed: 1 });
    const response = await declareAndEnd(game, "pass");
    expect(crowdRolls(response.events)).toHaveLength(1);
  });

  it("is Stalling after putting the ball down with Fumblerooski (FAQ)", async () => {
    const game = new HeadlessGame({
      scenario: scenario({ team1Roster: RosterName.ELVEN_UNION }),
      seed: 1,
    });
    const carrier = await carrierStepsUp(game);
    const dropped = await game.execute({
      type: "fumblerooski",
      playerId: fixtureValue(carrier).id,
      x: 15,
      y: 5,
    });
    expect(dropped.ok).toBe(true);
    const carrierId = fixtureValue(carrier).id;
    const response = await endActivationRollsCrowd(game, carrierId);
    expect(response.snapshot.stallingPlayerIds).toEqual([carrierId]);
  });

  it("is not Stalling once the player scores", async () => {
    const game = new HeadlessGame({ scenario: scenario({}), seed: 1 });
    const carrier = game.ctx.teams[0].players[0];
    const response = await declareMove(
      game,
      fixtureValue(carrier).id,
      [16, 17, 18, 19].map((x) => ({ x, y: 5 }))
    );
    expect(response.snapshot.score[game.ctx.teams[0].id]).toBe(1);
    expect(crowdRolls(response.events)).toEqual([]);
  });

  it("rolls when a stalling player's turn is ended mid-activation", async () => {
    const game = new HeadlessGame({ scenario: scenario({}), seed: 1 });
    const carrier = await carrierStepsUp(game);
    const response = await game.execute({ type: "end-turn" });
    expect(crowdRolls(response.events)).toHaveLength(1);
    expect(response.snapshot.stallingPlayerIds).toEqual([
      fixtureValue(carrier).id,
    ]);
  });
});
