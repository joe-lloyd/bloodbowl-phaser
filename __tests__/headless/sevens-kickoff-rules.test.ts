import { z } from "zod";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type Scenario } from "../../src/types/Scenario";
import { type Player, PlayerStatus } from "../../src/types/Player";
import { GameEventNames } from "../../src/types/events";
import { KickoffEvent } from "../../src/game/kickoff/kickoffEvents";
import { forceDice } from "../utils/test-helpers";
import { kickoffSetup, landingSquareOf } from "../utils/kickoffSetup";
import { enumerateDecision } from "../../src/simulation/candidates";
import { plannerCoach } from "../../src/simulation/ai/planner";
import { createCoachRng } from "../../src/simulation/rng";

const scenario: Scenario = {
  id: "sevens-kickoff-rules",
  name: "Sevens kick-off rules",
  description: "Team 1 on its Line of Scrimmage kicks to team 2.",
  setup: kickoffSetup(6, 14, 2),
};

const gameLog = (events: { name: string; data?: unknown }[]) =>
  events.filter((event) => event.name === GameEventNames.UI_GameLog).map((event) => event.data);

const highKickAnnounced = (events: { name: string; data?: unknown }[]) =>
  events
    .filter((event) => event.name === GameEventNames.UI_Announce)
    .map((event) => event.data)
    .filter((data) => z.object({ headline: z.literal(KickoffEvent.HIGH_KICK) }).safeParse(data).success)
    .map((data) => z.object({ subtitle: z.string() }).parse(data).subtitle)
    .at(-1);

const isOnSquare = (x: number, y: number) => (player: Player) =>
  player.gridPosition?.x === x && player.gridPosition.y === y;

function kick(
  dice: number[],
  target: { x: number; y: number },
  turn = 2
) {
  return kickIn(new HeadlessGame({ scenario, seed: 1 }), { dice, target, turn });
}

async function kickIn(
  game: HeadlessGame,
  { dice, target, turn }: { dice: number[]; target: { x: number; y: number }; turn: number }
) {
  game.ctx.gameService.seedTurnCounts(turn);
  forceDice(game.ctx.rng, dice);
  const response = await game.execute({
    type: "kick-ball",
    playerId: fixtureValue(game.ctx.teams[0].players[0]).id,
    ...target,
  });
  const rolls = response.events
    .filter((event) => event.name === GameEventNames.DiceRoll)
    .map((event) =>
      z
        .object({ rollType: z.string(), value: z.unknown(), total: z.number() })
        .parse(event.data)
    );
  const landing = landingSquareOf(response.events);
  return { game, response, rolls, landing };
}

describe("M3: kick-off deviation", () => {
  it("deviates the lower of 2D6 and logs both dice", async () => {
    const { rolls, landing } = await kick([5, 5, 2, 3, 4], { x: 15, y: 5 });

    expect(
      rolls.find((roll) => roll.rollType === "Kickoff Deviate Distance")
    ).toMatchObject({ value: [5, 2], total: 2 });
    expect(landing).toEqual({ x: 17, y: 5 });
  });
});
describe("K3: Time-Out", () => {
  it.each([
    [4, 5],
    [5, 4],
    [6, 5],
  ])(
    "moves the kicking team's marker from turn %i to %i",
    async (turn, after) => {
      const { game } = await kick([5, 1, 1, 1, 2], { x: 15, y: 5 }, turn);

      expect(game.ctx.gameService.getTurnNumber("team1")).toBe(after);
    }
  );
});

async function alertDefence() {
  return kick([5, 1, 1, 1, 3, 6], { x: 15, y: 5 });
}

describe("K4: Alert Defence", () => {

  it("gives the kicking coach D3+1 Open players", async () => {
    const { response } = await alertDefence();

    expect(response.pendingDecision).toMatchObject({
      type: "kickoff-event",
      event: KickoffEvent.ALERT_DEFENCE,
      chooserTeamId: "team1",
      selectionLimit: 4,
    });
  });

  it("moves a selected player one square into No Man's Land", async () => {
    const { game } = await alertDefence();
    const player = game.ctx.teams[0].players[0];
    expect(fixtureValue(player).gridPosition).toEqual({ x: 6, y: 2 });

    const selected = await game.execute({
      type: "kickoff-select-player",
      playerId: fixtureValue(player).id,
    });
    expect(selected.ok).toBe(true);
    await game.execute({ type: "kickoff-confirm" });
    const twoSquares = await game.execute({
      type: "kickoff-move-player",
      playerId: fixtureValue(player).id,
      x: 8,
      y: 2,
    });
    expect(twoSquares.ok).toBe(false);
    const moved = await game.execute({
      type: "kickoff-move-player",
      playerId: fixtureValue(player).id,
      x: 7,
      y: 1,
    });
    expect(moved.ok).toBe(true);
    expect(fixtureValue(player).gridPosition).toEqual({ x: 7, y: 1 });

    const again = await game.execute({
      type: "kickoff-move-player",
      playerId: fixtureValue(player).id,
      x: 8,
      y: 1,
    });
    expect(again.ok).toBe(false);

    expect(game.ctx.gameService.getKickoffEventStep()).toBeNull();
    expect(fixtureValue(player).gridPosition).toEqual({ x: 7, y: 1 });
  });

  it("refuses receiving players and the old re-set-up drop", async () => {
    const { game } = await alertDefence();
    const receiver = game.ctx.teams[1].players[0];
    const kicker = game.ctx.teams[0].players[1];

    const select = await game.execute({
      type: "kickoff-select-player",
      playerId: fixtureValue(receiver).id,
    });
    expect(select.ok).toBe(false);
    const redeploy = await game.execute({
      type: "kickoff-place-player",
      playerId: fixtureValue(kicker).id,
      x: 2,
      y: 3,
    });
    expect(redeploy.ok).toBe(false);
    expect(fixtureValue(kicker).gridPosition).toEqual({ x: 6, y: 3 });
  });
});
describe("K5: High Kick", () => {
  it("offers the step when the ball will land in the receiving half", async () => {
    const { response, landing } = await kick([5, 2, 2, 2, 3], { x: 15, y: 5 });

    expect(response.pendingDecision).toMatchObject({
      type: "kickoff-event",
      event: KickoffEvent.HIGH_KICK,
      chooserTeamId: "team2",
      landingSquare: { x: 17, y: 5 },
    });
    expect(landing).toBeUndefined();
  });

  it("has the computer stand its best catcher under the ball", async () => {
    const { game } = await kick([5, 2, 2, 2, 3], { x: 15, y: 5 });
    const point = await enumerateDecision(game, null);
    const choice = await plannerCoach.choose({
      game,
      snapshot: game.snapshot(),
      point,
      rng: createCoachRng(1),
    });
    const candidate = fixtureValue(point.candidates[choice.index]);
    for (const command of candidate.commands) await game.execute(command);
    const under = game.ctx.teams[1].players.find(isOnSquare(17, 5));
    expect(fixtureValue(under).id).toBe(
      fixtureValue(game.ctx.teams[1].players[0]).id
    );
  });

  it("tells the coaches when no receiving player is open", async () => {
    const game = new HeadlessGame({ scenario, seed: 1 });
    const receivers = game.ctx.teams[1].players;
    for (const player of receivers) player.status = PlayerStatus.PRONE;
    const { response } = await kickIn(game, { dice: [5, 2, 2, 2, 3], target: { x: 15, y: 5 }, turn: 2 });

    expect(response.pendingDecision?.type).not.toBe("kickoff-event");
    expect(gameLog(response.events)).toContain("High Kick: Away Team has no Open player to place under the ball.");
    expect(highKickAnnounced(response.events)).toBe("Away Team has no Open player to place under the ball.");
  });

  it.each([
    {
      where: "in No Man's Land",
      dice: [4, 1, 1, 2, 3],
      x: 13,
      said: "The ball lands in No Man's Land, so nobody may be placed under it.",
    },
    {
      where: "on a square a player holds",
      dice: [4, 1, 1, 2, 3],
      x: 15,
      said: "Human Lineman #4 already stands where the ball will land, so nobody else may be placed there.",
    },
    {
      where: "off the pitch",
      dice: [5, 2, 2, 2, 3],
      x: 19,
      said: "The kick is a touchback, so nobody is placed under the ball.",
    },
  ])("tells the coaches why nobody is placed when the ball lands $where", async ({ dice, x, said }) => {
    const { response } = await kick(dice, { x, y: 5 });

    expect(response.pendingDecision?.type).not.toBe("kickoff-event");
    expect(highKickAnnounced(response.events)).toBe(said);
  });
});
