import type { PlayerPlacement } from "../../../src/types/Scenario";
import { SkillType } from "../../../src/types/Skills";
import {
  type OptionCase,
  at,
  board,
  declared,
  optionSuite,
  ourId,
} from "./harness";

const S = SkillType;
const TROLL = { MA: 4, ST: 5, AG: 5, PA: 3, AV: 10 };
const OGRE = { MA: 5, ST: 5, AG: 4, AV: 10 };
const GOBLIN = { MA: 6, ST: 2, AG: 3, PA: 4, AV: 8 };

const thrower = (
  playerIndex: number,
  y: number,
  skills: SkillType[] = []
): PlayerPlacement =>
  at(playerIndex, [13, y], {
    skills: [S.THROW_TEAM_MATE, ...skills],
    stats: TROLL,
  });

const goblin = (): PlayerPlacement =>
  at(2, [14, 5], {
    hasBall: true,
    skills: [S.RIGHT_STUFF, S.DODGE],
    stats: { ...GOBLIN, MA: 2 },
  });

const lastTurn = (team1Placements: PlayerPlacement[]) => () =>
  board({ turn: 6, team1Placements });

const strongThrowers = (first: SkillType[], second: SkillType[]) =>
  lastTurn([
    thrower(0, 4, [S.STRONG_ARM, ...first]),
    thrower(1, 6, [S.STRONG_ARM, ...second]),
    goblin(),
  ]);

const throws =
  (index: number, more: Record<string, unknown> = {}) =>
  (subject: Parameters<typeof ourId>[0]) => ({
    type: "throw-teammate",
    throwerId: ourId(subject, index),
    ...more,
  });

const RECEIVER_RUN =
  "the turn value counts the other thrower's throw of the carrier and the carrier's own hand-off together, so running a thrower in as a receiver looks free on the last turn";

const SMALL_EDGE =
  "the edge is smaller than the noise of Hard at the lab's four samples";

const DOOM_DIVER = [S.RIGHT_STUFF, S.STUNTY, S.SWOOP, S.LETHAL_FLIGHT];

const CASES: OptionCase[] = [
  {
    name: "throws a slow carrier on the last turn when it cannot run in",
    board: lastTurn([thrower(0, 5), goblin()]),
    wants: (subject) => declared(ourId(subject, 0), "throwTeamMate"),
  },
  {
    name: "kicks the carrier with the Runt Punter, the surer launcher",
    board: lastTurn([
      at(0, [10, 6], { skills: [S.KICK_TEAM_MATE], stats: { ...OGRE, PA: 2 } }),
      at(1, [10, 4], {
        skills: [S.THROW_TEAM_MATE],
        stats: { ...OGRE, PA: 5 },
      }),
      at(2, [11, 5], {
        hasBall: true,
        skills: [S.RIGHT_STUFF, S.DODGE],
        stats: { MA: 2, ST: 1, AG: 3, PA: 4, AV: 6 },
      }),
    ]),
    wants: throws(0, { mode: "kick" }),
    plannerOnly: SMALL_EDGE,
  },
  {
    name: "throws a Swoop carrier with a facing towards the end zone",
    board: lastTurn([
      at(0, [9, 5], {
        skills: [S.THROW_TEAM_MATE],
        stats: { ...TROLL, MA: 1, PA: 4 },
      }),
      at(2, [10, 5], {
        hasBall: true,
        skills: [S.RIGHT_STUFF, S.DODGE, S.SWOOP],
        stats: { ...GOBLIN, MA: 1 },
      }),
    ]),
    wants: throws(0, { swoopFacing: "east" }),
  },
  {
    name: "throws with the Strong Arm thrower rather than a plain one",
    board: lastTurn([thrower(0, 4, [S.STRONG_ARM]), thrower(1, 6), goblin()]),
    wants: throws(0),
    gap: { planner: RECEIVER_RUN },
  },
  {
    name: "throws with the Bullseye thrower rather than a plain one",
    board: strongThrowers([S.BULLSEYE], []),
    wants: throws(0),
    gap: { planner: RECEIVER_RUN },
    plannerOnly: SMALL_EDGE,
  },
  {
    name: "throws with the thrower who is not Always Hungry",
    board: strongThrowers([S.ALWAYS_HUNGRY], []),
    wants: throws(1),
    gap: { planner: RECEIVER_RUN },
    plannerOnly: SMALL_EDGE,
  },
  {
    name: "throws the Lethal Flight Doom Diver, not a plain Goblin, onto their caged carrier",
    board: () =>
      board({
        team1Placements: [
          at(0, [10, 5], {
            skills: [S.THROW_TEAM_MATE, S.BULLSEYE],
            stats: TROLL,
          }),
          at(1, [9, 4], { skills: [S.RIGHT_STUFF, S.STUNTY], stats: GOBLIN }),
          at(2, [9, 6], { skills: DOOM_DIVER, stats: GOBLIN }),
        ],
        team2Placements: [
          at(0, [13, 4], {
            hasBall: true,
            stats: { MA: 6, ST: 4, AG: 3, PA: 4, AV: 8 },
          }),
          at(1, [12, 3]),
          at(2, [14, 3]),
          at(3, [12, 5]),
          at(4, [14, 5]),
        ],
      }),
    wants: (subject) => ({
      type: "throw-teammate",
      throwerId: ourId(subject, 0),
      teammateId: ourId(subject, 2),
      x: 13,
      y: 4,
    }),
    plannerOnly: SMALL_EDGE,
  },
];

optionSuite("throws every team-mate", CASES);
