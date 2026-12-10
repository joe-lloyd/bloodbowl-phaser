import type { ActionType } from "../../src/types/events";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type Scenario } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import type {
  CommandResponse,
  HeadlessCommand,
} from "../../src/headless/protocol";

function scenario(
  placements: Scenario["setup"]["team1Placements"],
  ball: { x: number; y: number }
): Scenario {
  return {
    id: "special-throw-limits",
    name: "Special throws in one Turn",
    description: "several throwers share one team Turn",
    setup: {
      team1Placements: placements,
      team2Placements: [{ playerIndex: 0, x: 18, y: 1 }],
      activeTeam: "team1",
      phase: GamePhase.PLAY,
      subPhase: SubPhase.TURN_RECEIVING,
      ballPosition: ball,
    },
  };
}

const throwerSquad = (firstThrowerExtra: SkillType[]) =>
  scenario(
    [
      { playerIndex: 0, x: 10, y: 9 },
      { playerIndex: 1, x: 12, y: 9 },
      { playerIndex: 2, x: 4, y: 5, skills: [SkillType.THROW_TEAM_MATE, ...firstThrowerExtra] },
      { playerIndex: 3, x: 5, y: 5, skills: [SkillType.RIGHT_STUFF] },
      { playerIndex: 4, x: 4, y: 2, skills: [SkillType.THROW_TEAM_MATE] },
      { playerIndex: 5, x: 4, y: 8, skills: [SkillType.KICK_TEAM_MATE] },
    ],
    { x: 10, y: 9 }
  );

const throwers = throwerSquad([]);
const dualKicker = throwerSquad([SkillType.KICK_TEAM_MATE]);

const bombers = scenario(
  [
    { playerIndex: 0, x: 1, y: 3, skills: [SkillType.BOMBARDIER] },
    { playerIndex: 1, x: 1, y: 7, skills: [SkillType.BOMBARDIER] },
    { playerIndex: 2, x: 1, y: 10 },
  ],
  { x: 15, y: 9 }
);

const kickAfterThrow = scenario(
  [
    { playerIndex: 0, x: 10, y: 9 },
    { playerIndex: 3, x: 5, y: 8, skills: [SkillType.RIGHT_STUFF] },
    { playerIndex: 5, x: 4, y: 8, skills: [SkillType.KICK_TEAM_MATE] },
  ],
  { x: 10, y: 9 }
);

const SEED = 5;

async function run(game: HeadlessGame, command: HeadlessCommand) {
  let response: CommandResponse = await game.execute(command);
  while (response.pendingDecision?.type === "reroll") {
    response = await game.execute({ type: "use-reroll", accept: false });
  }
  return response;
}

const id = (n: number) => `team1-player-${String(n + 1)}`;

function declare(game: HeadlessGame, n: number, action: ActionType) {
  return game.execute({
    type: "declare-action",
    playerId: id(n),
    action,
  });
}

describe("once-per-Turn special throws", () => {
  it("allows a Throw Team-mate after a Pass", async () => {
    const game = new HeadlessGame({ scenario: throwers, seed: SEED });
    await declare(game, 0, "pass");
    const pass = await run(game, {
      type: "pass",
      playerId: id(0),
      x: 12,
      y: 9,
    });
    expect(pass.snapshot.activeTeamId).toBe("team1");

    const teamMateDeclared = await declare(game, 2, "throwTeamMate");
    expect(teamMateDeclared.ok).toBe(true);
  });

  it("allows one Throw Team-mate and one Kick Team-mate, but not a second throw", async () => {
    const game = new HeadlessGame({ scenario: throwers, seed: SEED });
    await declare(game, 2, "throwTeamMate");
    const thrown = await run(game, {
      type: "throw-teammate",
      throwerId: id(2),
      teammateId: id(3),
      x: 7,
      y: 5,
    });
    expect(thrown.snapshot.activeTeamId).toBe("team1");

    const fourthDeclared = await declare(game, 4, "throwTeamMate");
    expect(fourthDeclared.ok).toBe(false);
    const fifthDeclared = await declare(game, 5, "throwTeamMate");
    expect(fifthDeclared.ok).toBe(true);
  });

  it("spends only the Kick Team-mate allowance when a player who can do both declares a kick", async () => {
    const game = new HeadlessGame({ scenario: dualKicker, seed: SEED });
    await game.execute({ type: "declare-action", playerId: id(2), action: "throwTeamMate", teamMateMode: "kick" });
    const kicked = await run(game, { type: "throw-teammate", throwerId: id(2), teammateId: id(3), x: 7, y: 5 });
    const rolls = kicked.events
      .filter((event) => event.name === "diceRoll")
      .map((event) => JSON.stringify(event.data));
    const secondKick = await declare(game, 5, "throwTeamMate");
    const throwAfter = await declare(game, 4, "throwTeamMate");

    expect([rolls.some((roll) => roll.includes("Kick Team-mate")), secondKick.ok, throwAfter.ok]).toEqual([true, false, true]);
  });

  it("lets a Kick Team-mate launch a player already thrown this Turn on a two-team pitch", async () => {
    const game = new HeadlessGame({ scenario: kickAfterThrow, seed: SEED });
    const state = game.ctx.gameService.getState();
    state.turn.spend = { ...state.turn.spend, thrownIds: [id(3)] };
    const declared = await declare(game, 5, "throwTeamMate");
    expect(declared.ok).toBe(true);

    const kicked = await run(game, {
      type: "throw-teammate",
      throwerId: id(5),
      teammateId: id(3),
      x: 9,
      y: 8,
      mode: "kick",
    });
    const rolls = kicked.events
      .filter((event) => event.name === "diceRoll")
      .map((event) => JSON.stringify(event.data));
    expect(rolls.some((roll) => roll.includes("Kick Team-mate"))).toBe(true);
  });

  it("refuses a Move after declaring Throw Bomb", async () => {
    const game = new HeadlessGame({ scenario: bombers, seed: SEED });
    const bombDeclared = await declare(game, 0, "throwBomb");
    expect(bombDeclared.ok).toBe(true);

    const move = await game.execute({
      type: "move",
      playerId: id(0),
      path: [{ x: 2, y: 3 }],
    });
    expect(move.ok).toBe(false);
    expect(move.reason).toBe(
      "command-failed: A player may not move during a throwBomb action"
    );
  });

  it("lets only one player throw a bomb each Turn", async () => {
    const game = new HeadlessGame({ scenario: bombers, seed: SEED });
    await declare(game, 0, "throwBomb");
    const bomb = await run(game, {
      type: "throw-bomb",
      throwerId: id(0),
      x: 8,
      y: 3,
    });
    expect(bomb.events.some((e) => e.name === "bombExploded")).toBe(true);
    expect(bomb.snapshot.activeTeamId).toBe("team1");

    const secondBombDeclared = await declare(game, 1, "throwBomb");
    expect(secondBombDeclared.ok).toBe(false);
  });
});
