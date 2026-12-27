import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { PlayerStatus } from "../../../src/types/Player";
import type { PlayerPlacement } from "../../../src/types/Scenario";
import { SkillType } from "../../../src/types/Skills";
import { RosterName } from "../../../src/types/Team";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import {
  type CaseGroup,
  type OptionCase,
  at,
  board,
  declared,
  ourId,
} from "./setup";

const S = SkillType;
const FIRST_HALF = { turn: 2, half2: false };
const LATE = { turn: 5, half2: true };
const LAST_OF_HALF = { turn: 6, half2: false };
const LAST_OF_MATCH = { turn: 6, half2: true };

type Clock = typeof FIRST_HALF;

function valued(subject: HeadlessGame, cost: number) {
  fixtureValue(subject.ctx.teams[0].players[0]).cost = cost;
  return subject;
}

function playing(subject: HeadlessGame, { turn, half2 }: Clock) {
  subject.ctx.gameService.seedTurnCounts(turn);
  subject.ctx.gameService.getState().turn.isHalf2 = half2;
  return subject;
}

const foul = (clock: Clock) => () =>
  playing(
    valued(
      board({
        turn: clock.turn,
        team1Roster: RosterName.ORC,
        team1Placements: [at(0, [9, 5])],
        team2Placements: [
          at(0, [10, 5], { status: PlayerStatus.PRONE, stats: { AV: 7 } }),
          at(1, [19, 1], { hasBall: true }),
        ],
      }),
      75_000
    ),
    clock
  );

const dodgeAndBlock = (clock: Clock) => () =>
  playing(
    valued(
      board({
        turn: clock.turn,
        team1Placements: [
          at(0, [9, 5], { stats: { ST: 4, AV: 7, AG: 2, MA: 6 } }),
        ],
        team2Placements: [
          at(0, [9, 6], {
            stats: { ST: 5, AV: 11 },
            skills: [S.STAND_FIRM, S.THICK_SKULL],
          }),
          at(1, [12, 5], {
            stats: { ST: 3, AV: 10, MA: 8, AG: 2 },
            skills: [S.CATCH],
          }),
          at(2, [19, 1], { hasBall: true }),
        ],
      }),
      250_000
    ),
    clock
  );

const TROLL = { MA: 4, ST: 5, AG: 5, PA: 3, AV: 10 };
const GOBLIN = { MA: 2, ST: 2, AG: 3, PA: 4, AV: 8 };
const LAUNCH: PlayerPlacement[] = [
  at(0, [13, 5], { skills: [S.THROW_TEAM_MATE], stats: TROLL }),
  at(2, [14, 5], {
    hasBall: true,
    skills: [S.RIGHT_STUFF, S.DODGE],
    stats: GOBLIN,
  }),
];

const lastGoblin = (clock: Clock) => () => {
  const subject = playing(
    board({ turn: clock.turn, team1Placements: LAUNCH }),
    clock
  );
  const [team] = subject.ctx.teams;
  for (const player of team.players)
    if (player.status === PlayerStatus.RESERVE)
      player.status = PlayerStatus.INJURED;
  return subject;
};

const MATCH_ENDS_AT_HALF_TIME =
  "with two players left the playouts' match ends at half time, and there throwing is the better play (+0.19)";

const LAST_RUNNER =
  "the planner prices losing its last runner in the first half below the touchdown chance of a throw at its best aim";

const throwsGoblin = (subject: HeadlessGame) =>
  declared(ourId(subject, 0), "throwTeamMate");

const CASES: OptionCase[] = [
  {
    name: "keeps a 75,000 fouler out of a foul in the first half",
    board: foul(FIRST_HALF),
    wants: (subject) => declared(ourId(subject, 0), "foul"),
    refuses: true,
    plannerOnly: "played on to half time 400 times, the foul is worth 0.10 touchdowns more",
  },
  {
    name: "fouls with the 75,000 fouler on the last turn of the match",
    board: foul(LAST_OF_MATCH),
    wants: (subject) => declared(ourId(subject, 0), "foul"),
  },
  {
    name: "keeps a 250,000 star out of a dodge-and-block in the first half",
    board: dodgeAndBlock(FIRST_HALF),
    wants: (subject) => declared(ourId(subject, 0), "blitz"),
    refuses: true,
  },
  {
    name: "takes the dodge-and-block with the star late in the second half",
    board: dodgeAndBlock(LATE),
    wants: (subject) => declared(ourId(subject, 0), "blitz"),
  },
  {
    name: "does not throw the last Goblin on the last turn of the first half",
    board: lastGoblin(LAST_OF_HALF),
    wants: throwsGoblin,
    refuses: true,
    gap: {
      planner: LAST_RUNNER,
      Hard: MATCH_ENDS_AT_HALF_TIME,
    },
  },
  {
    name: "throws the last Goblin on the last turn of the match",
    board: lastGoblin(LAST_OF_MATCH),
    wants: throwsGoblin,
  },
];

export const CLOCK: CaseGroup = {
  title: "takes more risk as the match runs out",
  cases: CASES,
};
