import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { parseJson } from "../../src/boundary/json";
import { matchSaveSchema } from "../../src/boundary/schemas/MatchSave";
import { freshSpend } from "../../src/game/rules/turnSpend";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type HeadlessCommand } from "../../src/headless/protocol";
import { enumerateDecision } from "../../src/simulation/candidates";
import { plannerCoach } from "../../src/simulation/ai/planner";
import { createCoachRng } from "../../src/simulation/rng";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import type { PlayerPlacement } from "../../src/types/Scenario";

interface Board {
  carrier: Omit<PlayerPlacement, "playerIndex">;
  mates?: Omit<PlayerPlacement, "playerIndex">[];
  opponents?: Omit<PlayerPlacement, "playerIndex">[];
  turn?: number;
  seed?: number;
}

const indexed = (
  placements: Omit<PlayerPlacement, "playerIndex">[],
  from = 0
) => placements.map((at, i) => ({ playerIndex: from + i, ...at }));

function punting({
  carrier,
  mates = [],
  opponents,
  turn = 6,
  seed = 1,
}: Board) {
  const game = new HeadlessGame({
    seed,
    scenario: {
      id: "punt-plans",
      name: "Punt plans",
      description: "",
      setup: {
        team1Placements: [
          { playerIndex: 0, skills: [SkillType.PUNT], ...carrier },
          ...indexed(mates, 1),
        ],
        team2Placements: indexed(opponents ?? [{ x: 1, y: 1 }]),
        ballPosition: { x: carrier.x, y: carrier.y },
        activeTeam: "team1",
        turn,
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        teamRerolls: { team1: 0, team2: 0 },
      },
    },
  });
  const turns = game.ctx.gameService.captureTurnManagerState();
  game.ctx.gameService.restoreTurnManagerState({
    ...turns,
    turnCounts: { ...turns.turnCounts, team2: turn - 1 },
  });
  return game;
}

function lastTurn(
  carrier: { x: number; y: number },
  mates: { x: number; y: number }[],
  turn = 6
) {
  return punting({
    carrier: { ...carrier, stats: { MA: 2, PA: 0 } },
    mates: mates.map((at) => ({ ...at, stats: { AG: 2 } })),
    turn,
  });
}

const passed = (game: HeadlessGame) => {
  game.ctx.gameService.getState().turn.spend = {
    ...freshSpend(),
    blitzed: [],
    fouled: [],
    passes: 1,
    handOffs: 1,
  };
};

async function choose(game: HeadlessGame): Promise<HeadlessCommand> {
  const point = await enumerateDecision(game, null);
  const choice = await plannerCoach.choose({
    game,
    snapshot: game.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const command = fixtureValue(point.candidates[choice.index]).commands[0];
  const { ok, reason } = await game.execute(command);
  expect(ok, reason).toBe(true);
  return command;
}

const carrierId = (game: HeadlessGame) =>
  fixtureValue(game.ctx.teams[0].players[0]).id;

const SLOW = { MA: 4, AG: 4, PA: 0 };

const besieged = (turn: number) =>
  punting({
    carrier: { x: 2, y: 5, stats: SLOW },
    opponents: [
      { x: 1, y: 4 },
      { x: 1, y: 6 },
      { x: 3, y: 6 },
      { x: 3, y: 4 },
    ],
    turn,
  });

describe("the computer's Punt", () => {
  const ENDZONE = [4, 5, 6].map((y) => ({ x: 19, y }));

  it("punts to team-mates in the end zone when nothing else can score", async () => {
    const game = lastTurn({ x: 14, y: 5 }, ENDZONE);
    passed(game);
    const actor = carrierId(game);
    expect(await choose(game)).toMatchObject({
      type: "declare-action",
      playerId: actor,
      action: "punt",
    });
    expect(await choose(game)).toEqual({
      type: "punt",
      playerId: actor,
      x: 1,
      y: 0,
    });
  });

  it("keeps the ball when there are turns left to carry it", async () => {
    const game = lastTurn({ x: 8, y: 5 }, [{ x: 7, y: 5 }], 2);
    for (let i = 0; i < 4; i++) {
      const command = await choose(game);
      if (command.type === "declare-action")
        expect(command.action).not.toBe("punt");
    }
  });

  it("punts a besieged ball away from its own end zone before the opponent's last turn", async () => {
    const game = besieged(6);
    expect(await choose(game)).toMatchObject({
      type: "declare-action",
      playerId: carrierId(game),
      action: "punt",
    });
    expect(await choose(game)).toEqual({
      type: "punt",
      playerId: carrierId(game),
      x: 1,
      y: 0,
    });
  });

  it("keeps a besieged ball while its own team has turns left to free it", async () => {
    const game = besieged(4);
    const command = await choose(game);
    expect(command).not.toMatchObject({ action: "punt" });
  });

  it("runs downfield first, then punts to a team-mate who can still score", async () => {
    const game = punting({
      carrier: { x: 4, y: 5, stats: { MA: 7, AG: 2, PA: 0 } },
      mates: [{ x: 16, y: 5, stats: { MA: 6, AG: 2 } }],
      seed: 2,
    });
    passed(game);
    const actor = carrierId(game);
    expect(await choose(game)).toMatchObject({
      type: "declare-action",
      playerId: actor,
      action: "punt",
    });
    const moves: HeadlessCommand[] = [];
    let command = await choose(game);
    while (command.type === "move") {
      moves.push(command);
      command = await choose(game);
    }
    expect(moves.length).toBeGreaterThan(0);
    expect(command).toMatchObject({ type: "punt", playerId: actor, x: 1 });
    for (let i = 0; i < 12 && game.snapshot().activeTeamId === "team1"; i++)
      await choose(game);
    expect(game.snapshot().score).toEqual({ team1: 1, team2: 0 });
  });

  it("does not walk off under a Punt it would not take on arrival", async () => {
    const save = parseJson(
      gunzipSync(
        readFileSync(
          path.join(__dirname, "../fixtures/punt-walk-off.save.json.gz")
        )
      ).toString(),
      matchSaveSchema
    );
    const game = new HeadlessGame({ matchSave: save });
    expect(await choose(game)).not.toMatchObject({ action: "punt" });
  });

  it("offers no second Punt in a turn", async () => {
    const game = lastTurn({ x: 14, y: 5 }, ENDZONE);
    const declared = async () => {
      const decision = await enumerateDecision(game, null);
      return decision.candidates
        .map((c) => c.commands[0])
        .filter((c) => c.type === "declare-action" && c.action === "punt");
    };
    expect(await declared()).toHaveLength(1);
    game.ctx.gameService.getState().turn.hasPunted = true;
    expect(await declared()).toHaveLength(0);
  });
});
