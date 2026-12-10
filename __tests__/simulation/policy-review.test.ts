import { fieldPlayer } from "./fixtures";
import type { ActionType } from "../../src/types/events";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { tacticalGame } from "../../scripts/coach/policy-lab/fixtures";
import { readBoard, key } from "../../src/simulation/ai/board";
import { context } from "../../src/simulation/ai/activationContext";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { canStillScore } from "../../src/simulation/ai/latePlans";
import { handoffActivations } from "../../src/simulation/ai/ballActivations";
import { secureBallActivations } from "../../src/simulation/ai/skillActivations";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { chain } from "../../src/simulation/ai/chance";
import type { Route } from "../../src/simulation/ai/routes";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createCoachRng } from "../../src/simulation/rng";
import { SkillType } from "../../src/types/Skills";
import type { Player } from "../../src/types/Player";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";

type Routes = ReturnType<typeof context>["routes"];
type SecureActivation = ReturnType<typeof secureBallActivations>[number];

const routesGiving =
  (receiverId: string, routes: Map<number, Route>, lookup: Routes): Routes =>
  (player) =>
    player.id === receiverId ? routes : lookup(player);

const spendDodgeIf = (spent: boolean, game: HeadlessGame, player: Player) => {
  if (spent)
    game.ctx.gameService.getRerollArbiter().consumeSkillReroll(player, SkillType.DODGE);
};

const securingChance = (plan: SecureActivation) => {
  if (plan.intent.kind !== "secure-ball")
    throw new Error("Expected securing route");
  return plan.intent.route.chance;
};

describe("policy review controls", () => {
  it("prices each scoring finish with the catch before choosing its route", () => {
    const game = tacticalGame(
      {
        teamRerolls: { team1: 1, team2: 0 },
        team1Placements: [
          { playerIndex: 0, x: 17, y: 5, hasBall: true, stats: { MA: 1 } },
          {
            playerIndex: 1,
            x: 18,
            y: 5,
            stats: { AG: 6 },
            skills: [SkillType.DODGE],
          },
        ],
      },
      { opponentTurnsPlayed: 6 }
    );
    const [carrier, receiver] = game.ctx.teams[0].players;
    const c = context({
      board: readBoard(game, fieldPlayer(carrier).teamId),
      w: DEFAULT_WEIGHTS,
      available: new Map<string, Set<ActionType>>([
        [fieldPlayer(carrier).id, new Set(["handoff" as const])],
        [fixtureValue(receiver).id, new Set(["move" as const])],
      ]),
    });
    const routes = new Map<number, Route>([
      [
        key({ x: 19, y: 4 }),
        {
          to: { x: 19, y: 4 },
          path: [{ x: 19, y: 4 }],
          squares: 1,
          rolls: [{ kind: "rush", target: 2 }],
          chance: chain({
            player: fixtureValue(receiver),
            rolls: [{ kind: "rush", target: 2 }],
            teamReroll: true,
          }),
        },
      ],
      [
        key({ x: 19, y: 5 }),
        {
          to: { x: 19, y: 5 },
          path: [{ x: 19, y: 5 }],
          squares: 1,
          rolls: [{ kind: "dodge", target: 2 }],
          chance: chain({
            player: fixtureValue(receiver),
            rolls: [{ kind: "dodge", target: 2 }],
            teamReroll: true,
          }),
        },
      ],
    ]);
    c.routes = routesGiving(fixtureValue(receiver).id, routes, c.routes);
    expect(
      fixtureValue(handoffActivations(c, fieldPlayer(carrier))[0]).value
    ).toBeCloseTo((385 / 1296) * 100 - 1, 10);
  });

  it("does not invent a final-turn transfer from an already activated carrier", async () => {
    const game = tacticalGame({
      team1Placements: [
        { playerIndex: 0, x: 10, y: 5, hasBall: true, stats: { MA: 1, PA: 2 } },
        { playerIndex: 1, x: 19, y: 5 },
      ],
    });
    const [carrier, receiver] = game.ctx.teams[0].players;
    await game.execute({
      type: "declare-action",
      playerId: fieldPlayer(carrier).id,
      action: "move",
    });
    await game.execute({
      type: "end-activation",
      playerId: fieldPlayer(carrier).id,
    });
    const board = readBoard(game, fieldPlayer(carrier).teamId);
    const available = new Map([
      [fixtureValue(receiver).id, new Set(["move" as const])],
    ]);
    expect(canStillScore(board, available)).toBe(false);
    expect(canStillScore({ ...board, turnsLeft: 1 }, available)).toBe(true);
  });

  it.each([
    { spent: false, expected: 1225 / 1296 },
    { spent: true, expected: 25 / 27 },
  ])(
    "prices both securing and pickup with spent Dodge=$spent",
    ({ spent, expected }) => {
      const game = tacticalGame({
        teamRerolls: { team1: 1, team2: 0 },
        team1Placements: [
          {
            playerIndex: 0,
            x: 16,
            y: 5,
            stats: { AG: 2 },
            skills: [SkillType.DODGE],
          },
        ],
        team2Placements: [{ playerIndex: 0, x: 15, y: 5 }],
        ballPosition: { x: 19, y: 5 },
      });
      const player = game.ctx.teams[0].players[0];
      spendDodgeIf(spent, game, fixtureValue(player));
      const c = context({
        board: readBoard(game, fixtureValue(player).teamId),
        w: DEFAULT_WEIGHTS,
        available: new Map([
          [fixtureValue(player).id, new Set(["secureBall" as const])],
        ]),
      });
      const plans = secureBallActivations(c, fieldPlayer(player));
      expect(plans).toHaveLength(1);
      expect(fixtureValue(plans[0]).intent.kind).toBe("secure-ball");
      expect(securingChance(fixtureValue(plans[0]))).toBeCloseTo(expected, 12);
    }
  );

  it("reprices retained positioning without borrowing the team reroll", async () => {
    const game = tacticalGame({
      turn: 1,
      teamRerolls: { team1: 1, team2: 0 },
      team1Placements: [
        {
          playerIndex: 0,
          x: 7,
          y: 5,
          stats: { AG: 2 },
          skills: [SkillType.DODGE],
        },
      ],
      team2Placements: [
        { playerIndex: 0, x: 7, y: 6 },
        { playerIndex: 1, x: 8, y: 6 },
      ],
    });
    const player = game.ctx.teams[0].players[0];
    const rolls = [{ kind: "dodge" as const, target: 2 }];
    const route: Route = {
      to: { x: 9, y: 5 },
      path: [
        { x: 8, y: 5 },
        { x: 9, y: 5 },
      ],
      squares: 2,
      rolls,
      chance: chain({
        player: fixtureValue(player),
        rolls: rolls,
        teamReroll: false,
      }),
    };
    const coach = createPlannerCoach();
    await game.execute({
      type: "declare-action",
      playerId: fixtureValue(player).id,
      action: "move",
    });
    coach.remember(game, {
      player: fieldPlayer(player),
      action: "move",
      intent: { kind: "reposition", role: "receiver", route },
      tier: "support",
      value: 999,
      rolls,
    }, null);
    game.ctx.gameService
      .getRerollArbiter()
      .consumeSkillReroll(fixtureValue(player), SkillType.DODGE);
    const point = await enumerateDecision(game, null);
    const choice = await coach.choose({
      game,
      snapshot: game.snapshot(),
      point,
      rng: createCoachRng(1),
    });
    expect(fixtureValue(point.candidates[choice.index]).commands[0]).toEqual({
      type: "end-activation",
      playerId: fixtureValue(player).id,
    });
  });
});
