import { describe, expect, it } from "vitest";
import type { CommandResponse, HeadlessCommand } from "../../src/headless/protocol";
import type { PlayerPlacement } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { PlayerStatus } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { startSession } from "../utils/headless-session";

interface Square {
  x: number;
  y: number;
}

interface Fall {
  how: string;
  runner?: Partial<PlayerPlacement>;
  opponents: PlayerPlacement[];
  ball?: Square;
  tired?: boolean;
  declare: Pick<Extract<HeadlessCommand, { type: "declare-action" }>, "action" | "blockReplacement">;
  act: (runner: string, opponent: string) => HeadlessCommand;
  push?: Square;
  dice: number[];
  order: string[];
}

const RUNNER = { x: 9, y: 5 };
const HURT = [6, 6, 3, 3];
const MARKER: PlayerPlacement = { playerIndex: 0, x: 10, y: 5 };
const block = (attackerId: string, defenderId: string): HeadlessCommand => ({ type: "block", attackerId, defenderId });
const walkWest = (playerId: string): HeadlessCommand => ({ type: "move", playerId, path: [{ x: 8, y: 5 }] });

const CARRIER_FALLS: Fall[] = [
  {
    how: "fails a Dodge", opponents: [MARKER], declare: { action: "move" }, act: walkWest,
    dice: [1, ...HURT, 1], order: ["Dodge", "Armour Roll", "Injury Roll", "Bounce Direction"],
  },
  {
    how: "fails a Rush", opponents: [], tired: true, declare: { action: "move" }, act: walkWest,
    dice: [1, ...HURT, 1], order: ["Rush", "Armour Roll", "Injury Roll", "Bounce Direction"],
  },
  {
    how: "fails a Jump", opponents: [{ ...MARKER, status: PlayerStatus.PRONE }], declare: { action: "move" },
    act: (playerId) => ({ type: "jump", playerId, x: 11, y: 5 }),
    dice: [1, ...HURT, 1], order: ["Jump", "Armour Roll", "Injury Roll", "Bounce Direction"],
  },
  {
    how: "fails the Rush into a Block", opponents: [MARKER], tired: true, declare: { action: "blitz" }, act: block,
    dice: [1, ...HURT, 1], order: ["Rush", "Armour Roll", "Injury Roll", "Bounce Direction"],
  },
  {
    how: "fails the Rush into a Stab", runner: { skills: [SkillType.STAB] }, opponents: [MARKER], tired: true,
    declare: { action: "blitz", blockReplacement: "stab" },
    act: (attackerId, defenderId) => ({ type: "stab", attackerId, defenderId }),
    dice: [1, ...HURT, 1], order: ["Rush", "Armour Roll", "Injury Roll", "Bounce Direction"],
  },
  {
    how: "is blown up by a Saboteur", opponents: [{ ...MARKER, skills: [SkillType.SABOTEUR] }],
    declare: { action: "block" }, act: block,
    dice: [6, 6, ...HURT, 1], order: ["Rolled 1 block dice", "Saboteur", "Armour Roll", "Injury Roll", "Bounce Direction"],
  },
];

const PUSHES: Fall[] = [
  {
    how: "bounces the ball a player is pushed onto before the Armour Roll for his POW",
    opponents: [MARKER], ball: { x: 11, y: 5 }, declare: { action: "block" }, act: block, push: { x: 11, y: 5 },
    dice: [6, 5, ...HURT], order: ["Rolled 1 block dice", "Bounce Direction", "Armour Roll", "Injury Roll"],
  },
  {
    how: "settles the Regeneration of a carrier hurt in the crowd before the throw-in",
    runner: { x: 9, y: 0 }, ball: { x: 10, y: 0 },
    opponents: [
      { playerIndex: 0, x: 10, y: 0, skills: [SkillType.REGENERATION] },
      { playerIndex: 1, x: 11, y: 0 },
      { playerIndex: 2, x: 11, y: 1 },
    ],
    declare: { action: "block" }, act: block, push: { x: 11, y: -1 },
    dice: [3, 6, 6, 1, 3, 3, 3],
    order: ["Rolled 1 block dice", "Injury by the Crowd", "Regeneration", "Throw-in Direction", "Throw-in Distance"],
  },
];

function answer({ pendingDecision }: CommandResponse, push: Square | undefined): HeadlessCommand | undefined {
  if (pendingDecision?.type === "block-dice") return { type: "choose-block-result", index: 0 };
  if (pendingDecision?.type === "push-direction") return { type: "choose-push-direction", ...fixtureValue(push) };
  if (pendingDecision?.type === "follow-up") return { type: "choose-follow-up", followUp: false };
  return undefined;
}

async function rolls(fall: Fall): Promise<string[]> {
  const session = startSession(
    {
      id: "fall-dice-order",
      name: fall.how,
      description: "",
      setup: {
        team1Placements: [{ playerIndex: 0, ...RUNNER, ...fall.runner }],
        team2Placements: [...fall.opponents, { playerIndex: 6, x: 18, y: 9 }],
        activeTeam: "team1",
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        ballPosition: fall.ball ?? RUNNER,
        teamRerolls: { team1: 0, team2: 0 },
      },
    },
    1,
    fall.dice
  );
  const { teams, gameService } = session.game.ctx;
  const runner = fixtureValue(teams[0].players[0]);
  await session.run({ type: "declare-action", playerId: runner.id, ...fall.declare });
  if (fall.tired) gameService.getState().turn.movementUsed.set(runner.id, runner.stats.MA);
  let next: HeadlessCommand | undefined = fall.act(runner.id, fixtureValue(teams[1].players[0]).id);
  while (next) next = answer(await session.run(next), fall.push);
  return session.rolled().map((roll) => roll.split(/ \(|:/, 1)[0] ?? "");
}

describe("the order of the dice when a player goes down", () => {
  it.each(CARRIER_FALLS)("rolls armour and injury before the ball bounces when the carrier $how", async (fall) => {
    expect(await rolls(fall)).toEqual(fall.order);
  });

  it.each(PUSHES)("$how", async (fall) => {
    expect(await rolls(fall)).toEqual(fall.order);
  });
});
