import type { PlayerPlacement } from "../../../src/types/Scenario";
import { SkillType } from "../../../src/types/Skills";
import {
  type CaseGroup,
  type OptionCase,
  at,
  board,
  declared,
  ourId,
} from "./setup";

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

function pastTheStalls() {
  const subject = board(
    {
      turn: 6,
      team1Placements: [
        at(0, [14, 12], { skills: [S.THROW_TEAM_MATE], stats: TROLL }),
        at(2, [15, 12], {
          hasBall: true,
          skills: [S.RIGHT_STUFF, S.DODGE],
          stats: { ...GOBLIN, MA: 3 },
        }),
        at(3, [12, 10]),
      ],
      team2Placements: [at(0, [3, 7]), at(1, [18, 13])],
    },
    1,
    { gameType: "gutter-bowl", venue: "gutter-street" }
  );
  subject.ctx.gameService.seedTurnCounts(6);
  subject.ctx.gameService.getState().turn.isHalf2 = true;
  return subject;
}

const SMALL_EDGE =
  "the edge is smaller than the noise of Hard at the lab's four samples";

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
        stats: { MA: 2, ST: 1, AG: 4, PA: 4, AV: 6 },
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
  },
  {
    name: "throws with the Bullseye thrower rather than a plain one",
    board: strongThrowers([S.BULLSEYE], []),
    wants: throws(0),
    plannerOnly: SMALL_EDGE,
  },
  {
    name: "throws a carrier over the market stalls in Gutter Bowl to score",
    board: pastTheStalls,
    wants: throws(0),
  },
  {
    name: "throws with the thrower who is not Always Hungry",
    board: strongThrowers([S.ALWAYS_HUNGRY], []),
    wants: throws(1),
    plannerOnly: SMALL_EDGE,
  },
];

export const TEAMMATE: CaseGroup = {
  title: "throws every team-mate",
  cases: CASES,
};
