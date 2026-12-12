import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import {
  tacticalGame,
  coachStep,
} from "../../scripts/coach/policy-lab/fixtures";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { SkillType } from "../../src/types/Skills";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase } from "../../src/types/GameState";
import { RosterName } from "../../src/types/Team";
import { readBoard } from "../../src/simulation/ai/board";
import { resultStake, scoreStake } from "../../src/simulation/ai/latePlans";
import { createComputerTeam } from "../fixtures/computerTeam";

type Game = Parameters<typeof coachStep>[0];
type Coach = Parameters<typeof coachStep>[1];

async function stepUntilPass(game: Game, coach: Coach) {
  let choice = await coachStep(game, coach);
  for (
    let i = 0;
    i < 12 && fixtureValue(choice.command).type !== "pass";
    i++
  )
    choice = await coachStep(game, coach);
  return choice;
}

async function stepWhile(
  game: Game,
  coach: Coach,
  keepGoing: (game: Game) => boolean
) {
  for (let i = 0; i < 12 && keepGoing(game); i++) await coachStep(game, coach);
}

async function playOutActivations(game: Game) {
  const coach = createPlannerCoach();
  await coachStep(game, coach);
  await stepWhile(game, coach, hasActivation);
}

const hasActivation = (game: Game) =>
  Boolean(game.ctx.gameService.getState().activePlayer);
const stillUnscored = (game: Game) =>
  game.ctx.gameService.getState().score["team1"] === 0;

describe("late-half scoring and preservation", () => {
  it("tries a low-probability final-turn pass when carrier progress cannot score", async () => {
    const game = tacticalGame({
      team1Placements: [
        { playerIndex: 0, x: 14, y: 5, hasBall: true, stats: { MA: 1, PA: 5 } },
        { playerIndex: 1, x: 19, y: 5, stats: { MA: 1, AG: 5 } },
      ],
    });
    const stepped1 = await coachStep(game, createPlannerCoach());
    expect(stepped1.command).toMatchObject(
      {
        type: "declare-action",
        action: "pass",
      }
    );
  });

  it.each([
    [2, 12, 16],
    [10, 14, 17],
  ])(
    "targets a final-turn scoring receiver instead of progress from x%i",
    async (carrier, progress, scorer) => {
      const game = tacticalGame(
        {
          team1Placements: [
            {
              playerIndex: 0,
              x: carrier,
              y: 5,
              hasBall: true,
              stats: { MA: 1, PA: 2, AG: 2 },
            },
            { playerIndex: 1, x: progress, y: 5, stats: { MA: 1, AG: 2 } },
            { playerIndex: 2, x: scorer, y: 5, stats: { MA: 1, AG: 2 } },
          ],
        },
        { opponentTurnsPlayed: 6 }
      );
      const choice = await stepUntilPass(game, createPlannerCoach());
      const receiver = fixtureValue(game.ctx.teams[0].players[2]).gridPosition;
      expect(choice.command).toMatchObject({ type: "pass", ...receiver });
      expect(receiver?.x).toBeGreaterThanOrEqual(scorer);
    }
  );

  it("prefers rushing into a better handoff when that alternative can score", async () => {
    const game = tacticalGame({
      team1Placements: [
        { playerIndex: 0, x: 15, y: 5, hasBall: true, stats: { MA: 1, PA: 5 } },
        { playerIndex: 1, x: 19, y: 5, stats: { MA: 1, AG: 5 } },
      ],
    });
    const stepped2 = await coachStep(game, createPlannerCoach());
    expect(stepped2.command).toMatchObject(
      {
        type: "declare-action",
        action: "handoff",
      }
    );
  });

  it("attempts a difficult final-turn scoring run rather than harmless progress", async () => {
    const game = tacticalGame({
      team1Placements: [
        { playerIndex: 0, x: 12, y: 5, hasBall: true, stats: { MA: 6, AG: 5 } },
      ],
      team2Placements: [{ playerIndex: 0, x: 11, y: 5 }],
    });
    const choice = await coachStep(game, createPlannerCoach());
    expect(choice.command).toMatchObject({
      type: "declare-action",
      action: "move",
    });
    expect(choice.note).toContain("runs in to score");
  });

  it("uses turn-five rushes when six safe squares leave no turn-six scoring reach", async () => {
    const game = tacticalGame({
      turn: 5,
      team1Placements: [
        { playerIndex: 0, x: 3, y: 5, hasBall: true, stats: { MA: 6 } },
      ],
    });
    await playOutActivations(game);
    expect(fixtureValue(game.ctx.teams[0].players[0]).gridPosition?.x).toBe(11);
  });

  it("keeps turn-five preparation away from an equally reachable exposed sideline", async () => {
    const game = tacticalGame(
      {
        turn: 5,
        team1Placements: [
          {
            playerIndex: 0,
            x: 5,
            y: 5,
            hasBall: true,
            stats: { MA: 6, AG: 5, ST: 2, AV: 6 },
          },
        ],
        team2Placements: [
          { playerIndex: 0, x: 12, y: 0, stats: { MA: 1, ST: 5 } },
        ],
      },
      { league: true, opponentTurnsPlayed: 4 }
    );
    await playOutActivations(game);
    expect(fixtureValue(game.ctx.teams[0].players[0]).gridPosition).toMatchObject({
      x: 11,
    });
    expect(
      fixtureValue(fixtureValue(game.ctx.teams[0].players[0]).gridPosition).y
    ).toBeGreaterThan(2);
    expect(
      fixtureValue(fixtureValue(game.ctx.teams[0].players[0]).gridPosition).y
    ).toBeLessThan(10);
  });

  it("takes the available turn-five equalizer instead of stalling while behind", async () => {
    const game = tacticalGame(
      {
        turn: 5,
        team1Placements: [
          { playerIndex: 0, x: 17, y: 5, hasBall: true, stats: { MA: 6 } },
        ],
      },
      { half2: true, score: [0, 1], opponentTurnsPlayed: 4 }
    );
    const coach = createPlannerCoach();
    const choice = await coachStep(game, coach);
    expect(choice.note).toContain("runs in to score");
    await stepWhile(game, coach, stillUnscored);
    expect(game.ctx.gameService.getState().score["team1"]).toBe(1);
  });

  it("withdraws a valuable league player from unnecessary exposure when scoring is out of reach", async () => {
    const game = tacticalGame(
      {
        team1Placements: [
          {
            playerIndex: 0,
            x: 9,
            y: 5,
            stats: { ST: 2, AG: 2, AV: 6, MA: 1 },
            skills: [SkillType.DODGE],
          },
        ],
        team2Placements: [
          {
            playerIndex: 0,
            x: 10,
            y: 5,
            hasBall: true,
            stats: { ST: 5, MA: 1 },
            skills: [SkillType.MIGHTY_BLOW],
          },
        ],
      },
      { league: true, opponentTurnsPlayed: 5 }
    );
    fixtureValue(game.ctx.teams[0].players[0]).cost = 600_000;
    const coach = createPlannerCoach();
    const stepped3 = await coachStep(game, coach);
    expect(stepped3.command).toMatchObject({
      type: "declare-action",
      action: "move",
    });
    const stepped4 = await coachStep(game, coach);
    expect(stepped4.command).toMatchObject({
      type: "move",
      path: [{ x: 8 }],
    });
  });

  it("screens an unreachable late-half carrier instead of offering a stronger opponent a free hit", async () => {
    const game = tacticalGame(
      {
        team1Placements: [
          { playerIndex: 0, x: 9, y: 5, stats: { ST: 2, AG: 2, MA: 6, AV: 7 } },
        ],
        team2Placements: [
          {
            playerIndex: 0,
            x: 12,
            y: 5,
            hasBall: true,
            stats: { ST: 5, MA: 1 },
          },
        ],
      },
      { league: true, opponentTurnsPlayed: 5 }
    );
    const stepped5 = await coachStep(game, createPlannerCoach());
    expect(stepped5.note).toBe(
      "moves to screen"
    );
  });

  it.each([
    [1, "block"],
    [6, "move"],
  ] as const)(
    "hits a Strength %i target or withdraws according to the actual matchup",
    async (strength, action) => {
      const game = tacticalGame(
        {
          team1Placements: [
            {
              playerIndex: 0,
              x: 9,
              y: 5,
              stats: { ST: 3, AG: 2, AV: 7, MA: 1 },
              skills: [SkillType.BLOCK, SkillType.DODGE],
            },
          ],
          team2Placements: [
            { playerIndex: 0, x: 10, y: 5, stats: { ST: strength, MA: 1 } },
            { playerIndex: 1, x: 1, y: 1, hasBall: true },
          ],
        },
        { league: true, opponentTurnsPlayed: 5 }
      );
      fixtureValue(game.ctx.teams[0].players[0]).cost = 600_000;
      const stepped = await coachStep(game, createPlannerCoach());
      expect(stepped.command).toMatchObject({ type: "declare-action", action });
    }
  );

  it("still hits an imminent opposing scorer when the defensive risk is worthwhile", async () => {
    const game = tacticalGame(
      {
        team1Placements: [
          { playerIndex: 0, x: 3, y: 5, stats: { ST: 5, AV: 9 } },
        ],
        team2Placements: [
          {
            playerIndex: 0,
            x: 2,
            y: 5,
            hasBall: true,
            stats: { ST: 2, MA: 6 },
          },
        ],
      },
      { league: true, opponentTurnsPlayed: 5 }
    );
    const stepped = await coachStep(game, createPlannerCoach());
    expect(stepped.command).toMatchObject({
      type: "declare-action",
      action: "block",
    });
  });
});

describe("the stake between drives, with every player off the pitch", () => {
  it.each([
    { when: "before the first kick-off", half2: false, played: 0, stakes: [1, 1] },
    { when: "after the last turn of the match", half2: true, played: 6, stakes: [0, 0] },
  ])("$when reads the result and score stakes as $stakes", ({ half2, played, stakes }) => {
    const game = new HeadlessGame({
      seed: 1,
      startingPhase: GamePhase.SETUP,
      teams: [
        createComputerTeam({ rosterName: RosterName.HUMAN, name: "Home", primaryColour: 1, advancementMode: "advanced-league" }),
        createComputerTeam({ rosterName: RosterName.ORC, name: "Away", primaryColour: 2, advancementMode: "advanced-league" }),
      ],
    });
    game.ctx.gameService.seedTurnCounts(played);
    game.ctx.gameService.getState().turn.isHalf2 = half2;
    const board = readBoard(game, game.ctx.teams[0].id);
    expect([board.ours.length, resultStake(board), scoreStake(board)]).toEqual([0, ...stakes]);
  });
});
