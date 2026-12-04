import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { HeadlessCommand } from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { PlayerStatus } from "../../src/types/Player";
import { RosterName } from "../../src/types/Team";
import { SkillType } from "../../src/types/Skills";
import type { PlayerPlacement, ScenarioSetup } from "../../src/types/Scenario";
import { enumerateDecision } from "../../src/simulation/candidates";
import {
  availableActions,
  createPlannerCoach,
  noteFor,
} from "../../src/simulation/ai/planner";
import { activations } from "../../src/simulation/ai/activations";
import { createCoachRng } from "../../src/simulation/rng";
import {
  context,
  forActivation,
} from "../../src/simulation/ai/activationContext";
import { readBoard } from "../../src/simulation/ai/board";
import { DEFAULT_WEIGHTS, type Weights } from "../../src/simulation/ai/weights";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { fieldPlayer } from "./fixtures";

type Setup = Pick<ScenarioSetup, "team1Placements" | "team2Placements"> &
  Partial<ScenarioSetup>;

function match(setup: Setup): HeadlessGame {
  return new HeadlessGame({
    seed: 1,
    scenario: {
      id: "priced-risk",
      name: "Priced risk",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 3,
        teamRerolls: { team1: 0, team2: 0 },
        ...setup,
      },
    },
  });
}

const at = (playerIndex: number, x: number, y: number): PlayerPlacement => ({
  playerIndex,
  x,
  y,
});

const stunned = (playerIndex: number, x: number, y: number) => ({
  ...at(playerIndex, x, y),
  status: PlayerStatus.STUNNED,
});

const secondId = (game: HeadlessGame) =>
  fixtureValue(game.ctx.teams[0].players[1]).id;

interface Step {
  command: HeadlessCommand;
  note: string;
}

async function playTurn(game: HeadlessGame): Promise<Step[]> {
  const coach = createPlannerCoach();
  const steps: Step[] = [];
  for (let i = 0; i < 80 && game.snapshot().activeTeamId === "team1"; i++) {
    const point = await enumerateDecision(game, null);
    const chosen = await coach.choose({
      game,
      snapshot: game.snapshot(),
      point,
      rng: createCoachRng(1),
    });
    const command = fixtureValue(point.candidates[chosen.index]).commands[0];
    steps.push({ command, note: chosen.note ?? "" });
    if (command.type === "end-turn") break;
    await game.execute(command);
  }
  return steps;
}

async function declarations(game: HeadlessGame): Promise<string[]> {
  const steps = await playTurn(game);
  return steps
    .filter(({ command }) => command.type === "declare-action")
    .map(({ command, note }) =>
      command.type === "declare-action"
        ? `${command.playerId} ${command.action}: ${note}`
        : note
    );
}

const looseBall = (team: PlayerPlacement[]) =>
  match({
    ballPosition: { x: 10, y: 5 },
    team1Placements: team,
    team2Placements: [at(0, 12, 3), at(1, 16, 5), at(2, 16, 2)],
  });

describe("safe moves first, risky ones last", () => {
  it("moves a chaser beside the loose ball before the pick-up", async () => {
    const game = looseBall(
      [at(0, 9, 4), at(1, 6, 2), at(2, 6, 8), at(3, 5, 5)]
    );
    const order = await declarations(game);
    expect(order.slice(0, 2)).toEqual([
      "team1-player-2 move: moves to chase",
      "team1-player-1 move: goes for the ball (Pick up: 3+)",
    ]);
  });

  it("picks the ball up first when the team-mates already stand beside it", async () => {
    const game = looseBall(
      [at(0, 9, 4), at(1, 11, 4), at(2, 11, 6), at(3, 10, 6)]
    );
    const [first] = await declarations(game);
    expect(first).toBe(
      "team1-player-1 move: goes for the ball (Pick up: 3+)"
    );
  });
});

const vargheist: PlayerPlacement = {
  ...at(0, 8, 5),
  stats: { MA: 5, ST: 5, AG: 4 },
  skills: [{ type: SkillType.BLOODLUST, parameter: "3+" }],
};

const vampires = (team: PlayerPlacement[], carrier: boolean) =>
  match({
    team1Roster: RosterName.VAMPIRE,
    team1Placements: team,
    team2Placements: [
      { ...at(0, 12, 5), ...(carrier && { hasBall: true as const }) },
      { ...at(1, 17, 2), ...(!carrier && { hasBall: true as const }) },
    ],
  });

describe("a Vargheist blitz with no Thrall beside him", () => {
  it("blitzes as the last activation, when a turnover costs no more moves", async () => {
    const game = vampires(
      [vargheist, stunned(1, 1, 1), stunned(2, 1, 9)],
      false
    );
    expect(await declarations(game)).toEqual(["team1-player-1 blitz: blitzes"]);
  });

  it("lets his team-mates move first when they still have moves to make", async () => {
    const game = vampires(
      [vargheist, at(1, 2, 1), at(2, 2, 9), at(3, 3, 5)],
      false
    );
    expect(await declarations(game)).toEqual([
      "team1-player-2 move: moves to chase",
      "team1-player-3 move: moves to chase",
      "team1-player-4 move: moves to chase",
      "team1-player-1 blitz: blitzes",
    ]);
  });

  it("moves a Thrall beside the square he blitzes from before he blitzes", async () => {
    const game = vampires(
      [vargheist, at(1, 9, 2), at(2, 3, 9), at(3, 3, 1)],
      true
    );
    const steps = await playTurn(game);
    const blitz = steps.findIndex(
      ({ command }) =>
        command.type === "declare-action" && command.action === "blitz"
    );
    const thrall = fixtureValue(game.ctx.teams[0].players[1]).gridPosition;
    expect(thrall).toEqual({ x: 11, y: 4 });
    expect(
      steps
        .slice(0, blitz)
        .some(
          ({ command }) =>
            command.type === "declare-action" &&
            command.playerId === secondId(game)
        )
    ).toBe(true);
  });
});

const thrower: PlayerPlacement = {
  ...at(0, 11, 5),
  skills: [SkillType.THROW_TEAM_MATE],
  stats: { MA: 4, ST: 5, AG: 5, PA: 3, AV: 10 },
};

const slowGoblin: PlayerPlacement = {
  ...at(1, 12, 5),
  hasBall: true,
  skills: [SkillType.RIGHT_STUFF, SkillType.DODGE],
  stats: { MA: 2, ST: 2, AG: 3, PA: 4, AV: 8 },
};

const launch = (turn: number) =>
  match({
    turn,
    team1Placements: [thrower, slowGoblin, at(2, 4, 2)],
    team2Placements: [at(0, 1, 1), at(1, 1, 9)],
  });

describe("the only way to score", () => {
  it("throws the slow carrier on the last turn", async () => {
    const [first] = await declarations(launch(6));
    expect(first).toBe(
      "team1-player-1 throwTeamMate: throws the ball carrier (Throw Team-mate: 4+, Landing: 3+)"
    );
  });

  it("walks the carrier on turn 2, with the score level", async () => {
    const order = await declarations(launch(2));
    expect(order[0]).toBe("team1-player-2 move: moves the ball carrier");
    expect(order.some((d) => d.includes("throwTeamMate"))).toBe(false);
  });
});

const goblinBeside = (ogreX: number) =>
  match({
    team1Roster: RosterName.GOBLIN,
    team2Roster: RosterName.OGRE,
    team1Placements: [at(1, ogreX + 1, 5), stunned(2, 15, 9)],
    team2Placements: [{ ...at(0, ogreX, 5), hasBall: true }, at(3, 12, 8)],
  });

const blockedBy = (steps: Step[]) =>
  steps.flatMap(({ command }) =>
    command.type === "block" ? [command.defenderId] : []
  );

describe("a Goblin's uphill block on an Ogre carrier", () => {
  it("blocks the Ogre who would score next turn", async () => {
    expect(blockedBy(await playTurn(goblinBeside(3)))).toEqual([
      "team2-player-1",
    ]);
  });

  it("leaves an Ogre carrier who cannot reach the end zone next turn", async () => {
    expect(blockedBy(await playTurn(goblinBeside(12)))).toEqual([
      "team2-player-4",
    ]);
  });
});

describe("a player's role for the turn", () => {
  it("moves the safe receivers into place before the blitz and the carrier", async () => {
    const game = match({
      team1Placements: [
        { ...at(0, 8, 5), hasBall: true },
        at(1, 7, 3),
        at(2, 7, 7),
        at(3, 6, 5),
      ],
      team2Placements: [at(0, 9, 5), at(1, 14, 3), at(2, 14, 7)],
    });
    const order = await declarations(game);
    expect(order.slice(0, 3)).toEqual([
      "team1-player-2 move: moves to receiver",
      "team1-player-3 blitz: blitzes",
      "team1-player-1 move: moves the ball carrier",
    ]);
  });
});

function turnover(game: HeadlessGame, w: Partial<Weights>, faller: number) {
  const board = readBoard(game, game.ctx.teams[0].id);
  const c = context({ board, w: { ...DEFAULT_WEIGHTS, ...w }, available: new Map() });
  const player = fieldPlayer(game.ctx.teams[0].players[faller]);
  return forActivation(c, player, 0).turnover;
}

const carrierGame = (setup: Partial<Setup> = {}) =>
  match({
    team1Placements: [{ ...at(0, 10, 5), hasBall: true }, at(1, 9, 4), at(2, 3, 3)],
    team2Placements: [at(0, 13, 5), at(1, 2, 9)],
    ...setup,
  });

describe("the situational turnover cost", () => {
  it("starts from the base when every extra term is off", () => {
    expect(turnover(carrierGame(), {}, 2)).toBe(DEFAULT_WEIGHTS.turnoverBase);
  });

  it("adds the re-roll term by the share of turns without a re-roll", () => {
    const game = carrierGame({ teamRerolls: { team1: 1, team2: 0 } });
    expect(turnover(game, { turnoverRerolls: 8 }, 2)).toBeCloseTo(
      DEFAULT_WEIGHTS.turnoverBase + 8 * (1 - 1 / 4),
      12
    );
  });

  it("adds the carrier term when the fallen player leaves the carrier short of a cage", () => {
    expect(turnover(carrierGame(), { turnoverCarrier: 8 }, 2)).toBeCloseTo(
      DEFAULT_WEIGHTS.turnoverBase + 8 * (3 / 4),
      12
    );
    expect(turnover(carrierGame(), { turnoverCarrier: 8 }, 1)).toBe(
      DEFAULT_WEIGHTS.turnoverBase + 8
    );
  });

  it("adds the score term for each touchdown behind, late in the match", () => {
    const game = carrierGame({ turn: 6 });
    game.ctx.gameService.getState().score[game.ctx.teams[1].id] = 1;
    expect(turnover(game, { turnoverBehind: 11 }, 2)).toBeCloseTo(
      DEFAULT_WEIGHTS.turnoverBase + 11 * (5 / 11),
      12
    );
  });

  it("adds the marker term when the player who falls marks their carrier", () => {
    const game = goblinBeside(3);
    expect(turnover(game, { turnoverMarker: 16 }, 1)).toBe(
      DEFAULT_WEIGHTS.turnoverBase + 16
    );
    expect(turnover(game, { turnoverMarker: 16 }, 2)).toBe(
      DEFAULT_WEIGHTS.turnoverBase
    );
  });

  it("adds the value the rest of the turn would lose", () => {
    const board = readBoard(carrierGame(), "team1");
    const c = context({ board, w: DEFAULT_WEIGHTS, available: new Map() });
    const player = fieldPlayer(carrierGame().ctx.teams[0].players[2]);
    expect(forActivation(c, player, 30).turnover).toBe(
      DEFAULT_WEIGHTS.turnoverBase + 30
    );
  });
});

const deepDodge = (rerolls: number, turn: number) =>
  match({
    turn,
    teamRerolls: { team1: rerolls, team2: 0 },
    team1Placements: [
      { ...at(0, 8, 5), hasBall: true, stats: { PA: 3 } },
      { ...at(1, 9, 2), stats: { MA: 8, AG: 3 } },
    ],
    team2Placements: [at(0, 10, 2), at(1, 11, 5), at(2, 3, 8)],
  });

async function receiverPlans(game: HeadlessGame): Promise<string[]> {
  const point = await enumerateDecision(game, null);
  return activations({
    board: readBoard(game, "team1"),
    w: DEFAULT_WEIGHTS,
    available: availableActions(point.candidates),
  })
    .filter((plan) => plan.player.id === secondId(game))
    .map((plan) => noteFor(plan));
}

describe("a positioning dodge below the old 92% floor", () => {
  it("goes deep on a 3+ dodge when a team re-roll is spare", async () => {
    expect(await receiverPlans(deepDodge(3, 4))).toEqual([
      "moves to deep (Dodge: 3+)",
    ]);
  });

  it("stays when the team has no re-roll", async () => {
    expect(await receiverPlans(deepDodge(0, 4))).toEqual([]);
  });

  it("stays when the one re-roll is needed for the turns still to come", async () => {
    expect(await receiverPlans(deepDodge(1, 2))).toEqual([]);
  });
});
