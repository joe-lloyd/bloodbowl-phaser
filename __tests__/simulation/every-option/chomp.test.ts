import { expect, it } from "vitest";
import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type { PlayerPlacement } from "../../../src/types/Scenario";
import { SkillType } from "../../../src/types/Skills";
import { enumerateDecision } from "../../../src/simulation/candidates";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import type { HeadlessCommand } from "../../../src/headless/protocol";
import { PlayerCondition, hasCondition } from "../../../src/types/Player";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import {
  type OptionCase,
  type Plan,
  at,
  board,
  chooseAndExecute,
  declared,
  optionSuite,
  ourId,
  reach,
  theirId,
} from "./harness";

const S = SkillType;

const hopper = (square: readonly [number, number]) =>
  at(0, square, {
    stats: { MA: 7, ST: 3, AG: 3, PA: 4, AV: 8 },
    skills: [S.MONSTROUS_MOUTH, S.DODGE],
  });

const FAST_DODGER = { stats: { MA: 8, ST: 3, AG: 2 }, skills: [S.DODGE, S.BLOCK] };

function turnsPlayed(subject: HeadlessGame, turns: number) {
  subject.ctx.gameService.seedTurnCounts(turns);
  return subject;
}

const chomps = (subject: HeadlessGame) => declared(ourId(subject, 0), "chomp");

const theirCarrier = (carrier: Partial<PlayerPlacement>, other: PlayerPlacement) => () =>
  turnsPlayed(
    board({
      turn: 4,
      team1Placements: [hopper([4, 5]), at(1, [3, 4])],
      team2Placements: [at(0, [3, 5], { hasBall: true, ...carrier }), other],
    }),
    4
  );

const fastCarrier = theirCarrier(
  { stats: { MA: 8, ST: 4, AG: 2 }, skills: [S.DODGE, S.BLOCK] },
  at(1, [12, 2])
);

const ourDrive = (blitzer: PlayerPlacement, chomperAt: readonly [number, number]) => () =>
  turnsPlayed(
    board({
      team1Placements: [hopper(chomperAt), at(1, [6, 8], { hasBall: true })],
      team2Placements: [blitzer],
    }),
    3
  );

const CASES: OptionCase[] = [
  {
    name: "chomps a fast Dodge and Block carrier a team-mate can only block on one die",
    board: fastCarrier,
    wants: chomps,
  },
  {
    name: "chomps the only fast blitzer who can reach our carrier",
    board: ourDrive(at(0, [14, 5], FAST_DODGER), [13, 5]),
    wants: chomps,
  },
  {
    name: "chomps a fast receiver near our end zone on their last turn",
    board: () =>
      turnsPlayed(
        board({
          turn: 5,
          team1Placements: [hopper([5, 5])],
          team2Placements: [
            at(0, [4, 5], { stats: { MA: 8, ST: 2, AG: 2 }, skills: [S.DODGE, S.CATCH] }),
            at(1, [9, 1], { hasBall: true, stats: { MA: 4, AG: 5, PA: 5 } }),
          ],
        }),
        5
      ),
    wants: chomps,
    gap: {
      Hard: "the end-of-turn score counts only the carrier's reach, so it cannot see a pinned receiver",
    },
  },
  {
    name: "leaves a slow lineman who was not going anywhere",
    board: ourDrive(at(0, [0, 0], { stats: { MA: 4, ST: 3, AG: 4 } }), [1, 1]),
    wants: chomps,
    refuses: true,
  },
  {
    name: "blocks a slow-to-escape carrier it knocks down on two dice instead of chomping",
    board: () =>
      turnsPlayed(
        board({
          turn: 4,
          team1Placements: [
            at(0, [4, 5], {
              stats: { MA: 6, ST: 4, AG: 3, PA: 0, AV: 9 },
              skills: [S.MONSTROUS_MOUTH, S.FRENZY],
            }),
          ],
          team2Placements: [
            at(0, [3, 5], { hasBall: true, stats: { MA: 8, ST: 2, AG: 2 } }),
            at(1, [12, 2]),
          ],
        }),
        4
      ),
    wants: chomps,
    refuses: true,
  },
  {
    name: "does not chomp a carrier who knocks the Chomper aside and runs",
    board: theirCarrier(
      { stats: { MA: 7, ST: 5, AG: 3 }, skills: [S.BLOCK, S.MIGHTY_BLOW] },
      at(1, [5, 6], { stats: { ST: 2, AV: 7 } })
    ),
    wants: chomps,
    refuses: true,
  },
];

const pinnedPush: Plan = {
  setup: {
    team1Placements: [hopper([3, 4]), at(1, [5, 5], { stats: { ST: 4 }, skills: [S.BLOCK] })],
    team2Placements: [
      at(0, [4, 5], { hasBall: true, stats: { MA: 8, ST: 3, AG: 2 }, skills: [S.DODGE] }),
    ],
  },
  script: (subject) => [
    { type: "declare-action", playerId: ourId(subject, 0), action: "chomp" },
    {
      type: "special-action",
      action: "chomp",
      attackerId: ourId(subject, 0),
      defenderId: theirId(subject, 0),
    },
    ...blockBy(subject, 1),
  ],
  face: "push",
};

const blockBy = (subject: HeadlessGame, index: number): HeadlessCommand[] => [
  { type: "declare-action", playerId: ourId(subject, index), action: "block" },
  { type: "block", attackerId: ourId(subject, index), defenderId: theirId(subject, 0) },
];

async function chompedCarrierPushed() {
  const subject = await reach(pinnedPush, (pending) => pending.type === "push-direction");
  expect(hasCondition(fixtureValue(subject.ctx.teams[1].players[0]), PlayerCondition.CHOMPED)).toBe(true);
  return subject;
}

async function chompedFirst(): Promise<HeadlessGame> {
  for (let seed = 1; seed <= 40; seed++) {
    const subject = turnsPlayed(
      board(
        {
          turn: 4,
          team1Placements: [hopper([5, 5]), at(1, [10, 8])],
          team2Placements: [
            at(0, [4, 5], { hasBall: true, stats: { MA: 8, ST: 4, AG: 2 }, skills: [S.DODGE, S.BLOCK] }),
            at(1, [11, 8], { stats: { ST: 2, AV: 7 } }),
          ],
        },
        seed
      ),
      4
    );
    for (const command of pinnedPush.script(subject).slice(0, 2)) await subject.execute(command);
    if (hasCondition(fixtureValue(subject.ctx.teams[1].players[0]), PlayerCondition.CHOMPED))
      return subject;
  }
  throw new Error("No seed lands the Chomp");
}

CASES.push({
  name: "moves a second marker onto a Chomped fast carrier rather than block a lineman",
  board: chompedFirst,
  wants: (subject) => declared(ourId(subject, 1), "move"),
  gap: {
    Hard: "the end-of-turn score credits a second marker at its usual weight, not for the escape it takes from a pinned carrier",
  },
}, {
  name: "pushes a Chomped carrier to a square the Chomper still marks",
  board: chompedCarrierPushed,
  wants: () => ({ type: "choose-push-direction", x: 3, y: 5 }),
});

optionSuite("Chomp", CASES);

it("chomps the fast carrier before the team-mate's risky block", async () => {
  const subject = fastCarrier();
  const point = await enumerateDecision(subject, null);
  const { command } = await chooseAndExecute(subject, createPlannerCoach(), point);
  expect(command).toMatchObject(chomps(subject));
});
