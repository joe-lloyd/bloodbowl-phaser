import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type HeadlessCommand } from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { type PlayerPlacement } from "../../src/types/Scenario";
import { RosterName } from "../../src/types/Team";
import { PlayerStatus } from "../../src/types/Player";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { createCoachRng } from "../../src/simulation/rng";
import { fixtureValue } from "../../src/testing/fixtureValue";
import type { MatchFormat } from "../../src/game/variants/activeMatch";
import { MARKET, SEVENS, SEWER, forceDice } from "../utils/pitchGame";

const FANATIC_INDEX = 6;

function game(
  ours: PlayerPlacement[],
  theirs: PlayerPlacement[],
  { seed = 1, format = SEVENS }: { seed?: number; format?: MatchFormat } = {}
): HeadlessGame {
  return new HeadlessGame({
    seed,
    format,
    scenario: {
      id: "ball-and-chain-plans",
      name: "Ball & Chain choices",
      description: "",
      setup: {
        team1Roster: RosterName.GOBLIN,
        team1Placements: ours,
        team2Placements: theirs,
        activeTeam: "team1",
        turn: 3,
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        teamRerolls: { team1: 0, team2: 0 },
      },
    },
  });
}

function fanaticId(subject: HeadlessGame): string {
  const fanatic = subject.ctx.teams[0].players.find(
    (p) => p.positionName === "Fanatic"
  );
  return fixtureValue(fanatic).id;
}

async function choose(subject: HeadlessGame): Promise<HeadlessCommand> {
  const coach = createPlannerCoach();
  const point = await enumerateDecision(subject, null);
  const choice = await coach.choose({
    game: subject,
    snapshot: subject.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const command = fixtureValue(point.candidates[choice.index]).commands[0];
  const response = await subject.execute(command);
  expect(response.ok, JSON.stringify(command)).toBe(true);
  return command;
}

const fanatic: PlayerPlacement = { playerIndex: FANATIC_INDEX, x: 10, y: 5 };

const spent: PlayerPlacement = {
  playerIndex: 1,
  x: 2,
  y: 9,
  status: PlayerStatus.STUNNED,
};

function nextToTwo(seed = 1): HeadlessGame {
  return game(
    [fanatic, spent],
    [
      { playerIndex: 0, x: 11, y: 4 },
      { playerIndex: 1, x: 11, y: 5 },
      { playerIndex: 2, x: 11, y: 6 },
      { playerIndex: 3, x: 18, y: 1, hasBall: true },
    ],
    { seed }
  );
}

describe("Ball & Chain plans", () => {
  it("swings a Fanatic standing next to opponents and away from his team-mates", async () => {
    const subject = nextToTwo();
    const id = fanaticId(subject);
    expect(await choose(subject)).toEqual({
      type: "declare-action",
      playerId: id,
      action: "ballAndChain",
    });
    expect(await choose(subject)).toEqual({
      type: "ball-and-chain",
      playerId: id,
      x: 1,
      y: 0,
    });
  });

  it("swings a caged Fanatic last, once his team-mates and carrier have left his path", async () => {
    const subject = game(
      [
        fanatic,
        { playerIndex: 0, x: 9, y: 5, hasBall: true },
        { playerIndex: 1, x: 11, y: 5 },
        { playerIndex: 2, x: 10, y: 4 },
        { playerIndex: 3, x: 10, y: 6 },
        { playerIndex: 4, x: 9, y: 4 },
        { playerIndex: 5, x: 9, y: 6 },
      ],
      [
        { playerIndex: 0, x: 13, y: 5 },
        { playerIndex: 1, x: 6, y: 2 },
      ]
    );
    const id = fanaticId(subject);
    const declared: HeadlessCommand[] = [];
    for (let i = 0; i < 40; i++) {
      if (
        subject.ctx.gameService.getState().turn.teamId !==
        subject.ctx.teams[0].id
      )
        break;
      const command = await choose(subject);
      if (command.type === "end-turn") break;
      declared.push(command);
    }
    const declarations = declared.filter((c) => c.type === "declare-action");
    expect(declarations.at(-1)).toEqual({
      type: "declare-action",
      playerId: id,
      action: "ballAndChain",
    });
    expect(declarations).toHaveLength(7);
    expect(
      declared.flatMap((c) => (c.type === "ball-and-chain" ? [c.x] : []))
    ).toEqual([1, 1, 1]);
  });

  it.each([
    ["an open Sevens pitch", SEVENS, { x: -1, y: 0 }],
    ["a market stall", MARKET, { x: 0, y: 1 }],
    ["a sewer pit", SEWER, { x: 0, y: 1 }],
  ] as const)("goes round %s to reach two opponents behind it", async (_, format, facing) => {
    const subject = game(
      [{ playerIndex: FANATIC_INDEX, x: 10, y: 5 }, spent],
      [
        { playerIndex: 0, x: 8, y: 6 },
        { playerIndex: 1, x: 7, y: 6 },
        { playerIndex: 3, x: 18, y: 9, hasBall: true },
      ],
      { format }
    );
    const id = fanaticId(subject);
    await choose(subject);
    expect(await choose(subject)).toEqual({
      type: "ball-and-chain",
      playerId: id,
      ...facing,
    });
  });

  it("swings on from where a market stall stops him, as the engine plays it", async () => {
    const subject = game(
      [{ playerIndex: FANATIC_INDEX, x: 10, y: 2 }, spent],
      [
        { playerIndex: 0, x: 8, y: 1 },
        { playerIndex: 1, x: 9, y: 1 },
        { playerIndex: 3, x: 18, y: 9, hasBall: true },
      ],
      { format: MARKET }
    );
    const id = fanaticId(subject);
    const west = { type: "ball-and-chain", playerId: id, x: -1, y: 0 };
    await choose(subject);
    forceDice(subject.ctx.rng, [3]);
    expect(await choose(subject)).toEqual(west);
    const fanatic = fixtureValue(
      subject.ctx.teams[0].players.find((p) => p.id === id)
    );

    expect(fanatic.gridPosition).toEqual({ x: 10, y: 2 });
    expect(subject.ctx.gameService.getMovementUsed(id)).toBe(1);
    expect(await choose(subject)).toEqual(west);
  });

  it("plays a whole swing through the engine and reaches the next decision", async () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const subject = nextToTwo(seed);
      const id = fanaticId(subject);
      expect(await choose(subject)).toMatchObject({
        playerId: id,
        action: "ballAndChain",
      });
      let steps = 0;
      while (subject.ctx.gameService.getState().activePlayer?.id === id) {
        await choose(subject);
        steps++;
        expect(steps).toBeLessThan(30);
      }
      const point = await enumerateDecision(subject, null);
      expect(point.candidates.length).toBeGreaterThan(0);
    }
  });

  it("pushes a team-mate the Fanatic lurches into rather than knock him down", async () => {
    const picked: string[] = [];
    for (let seed = 1; picked.length < 3 && seed < 200; seed++) {
      const subject = game(
        [
          fanatic,
          { playerIndex: 1, x: 11, y: 4 },
          { playerIndex: 2, x: 11, y: 5 },
          { playerIndex: 3, x: 11, y: 6 },
        ],
        [{ playerIndex: 0, x: 18, y: 1, hasBall: true }],
        { seed }
      );
      const id = fanaticId(subject);
      await subject.execute({
        type: "declare-action",
        playerId: id,
        action: "ballAndChain",
      });
      await subject.execute({
        type: "ball-and-chain",
        playerId: id,
        x: 1,
        y: 0,
      });
      const point = await enumerateDecision(subject, null);
      const pending = point.pending;
      if (pending?.type !== "block-dice" || pending.choiceStage !== "pick")
        continue;
      const types = new Set(pending.options.map((o) => o.type));
      if (!types.has("push") || !types.has("pow")) continue;
      const command = await choose(subject);
      expect(command.type).toBe("choose-block-result");
      if (command.type === "choose-block-result")
        picked.push(fixtureValue(pending.options[command.index]).type);
    }
    expect(picked).toEqual(["push", "push", "push"]);
  });
});
