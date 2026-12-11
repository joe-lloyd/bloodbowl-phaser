import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { PlayerStatus } from "../../../src/types/Player";
import type { PlayerPlacement } from "../../../src/types/Scenario";
import { SkillType } from "../../../src/types/Skills";
import {
  type CaseGroup,
  type OptionCase,
  STAR_VALUE,
  at,
  board,
  lastTurnOfMatch,
  league,
  ourId,
  priced,
  theirId,
} from "./setup";

const S = SkillType;
const LINEMAN_VALUE = 50_000;
const FAR_CARRIER = at(2, [1, 1], { hasBall: true });
const HITTER = at(0, [10, 5], {
  stats: { ST: 4 },
  skills: [S.BLOCK, S.MIGHTY_BLOW],
});

type Setup = Parameters<typeof board>[0];

const pricedPair = (subject: HeadlessGame) =>
  priced(subject, 1, [LINEMAN_VALUE, STAR_VALUE]);

const lastTurn = (setup: Setup) =>
  pricedPair(lastTurnOfMatch(board({ turn: 6, ...setup })));

const standingPair: PlayerPlacement[] = [
  at(0, [11, 4], { stats: { ST: 3, AV: 7 } }),
  at(1, [11, 6], { stats: { ST: 3, AV: 9 } }),
  FAR_CARRIER,
];

const pronePair: PlayerPlacement[] = [
  at(0, [11, 4], { status: PlayerStatus.PRONE, stats: { AV: 7 } }),
  at(1, [11, 6], { status: PlayerStatus.PRONE, stats: { AV: 9 } }),
  FAR_CARRIER,
];

const starHit = () =>
  lastTurn({ team1Placements: [HITTER], team2Placements: standingPair });

function scored(subject: HeadlessGame, ours: number, theirs: number) {
  const { score } = subject.ctx.gameService.getState();
  score[subject.ctx.teams[0].id] = ours;
  score[subject.ctx.teams[1].id] = theirs;
  return subject;
}

function theirTurnToCome(subject: HeadlessGame) {
  const turns = subject.ctx.gameService.captureTurnManagerState();
  turns.turnCounts[subject.ctx.teams[1].id] = 5;
  subject.ctx.gameService.restoreTurnManagerState(turns);
  return subject;
}

const anyHit = (subject: HeadlessGame) => ({
  type: "block",
  attackerId: ourId(subject, 0),
});

const hits = (target: number) => (subject: HeadlessGame) => ({
  type: "block",
  attackerId: ourId(subject, 0),
  defenderId: theirId(subject, target),
});

const CASES: OptionCase[] = [
  {
    name: "hits their 200,000 star rather than an easier lineman on the last turn of a league match",
    board: () => league(starHit()),
    wants: hits(1),
  },
  {
    name: "fouls their prone star rather than an easier lineman on the last turn of a league match",
    board: () =>
      league(
        lastTurn({
          team1Placements: [at(0, [10, 5])],
          team2Placements: pronePair,
        })
      ),
    wants: (subject) => ({
      type: "foul",
      playerId: ourId(subject, 0),
      x: 11,
      y: 6,
    }),
  },
  {
    name: "makes no hit after the final whistle can change nothing in a one-off match",
    board: starHit,
    wants: anyHit,
    refuses: true,
  },
  {
    name: "scores the winning touchdown instead of a risky hit on their star",
    board: () =>
      league(
        lastTurn({
          team1Placements: [
            at(0, [10, 5], { stats: { ST: 3 } }),
            at(1, [15, 5], { hasBall: true, stats: { MA: 6 } }),
          ],
          team2Placements: [
            at(0, [2, 9]),
            at(1, [11, 5], { stats: { ST: 3, AV: 9 } }),
          ],
        })
      ),
    wants: anyHit,
    refuses: true,
  },
  {
    name: "hits their carrier rather than their star while they can still equalise",
    board: () =>
      league(
        theirTurnToCome(
          scored(
            lastTurn({
              team1Placements: [{ ...HITTER, x: 4, y: 5 }],
              team2Placements: [
                at(0, [3, 5], { hasBall: true, stats: { ST: 3, AV: 8 } }),
                at(1, [5, 6], { stats: { ST: 3, AV: 8 } }),
              ],
            }),
            1,
            0
          )
        )
      ),
    wants: hits(0),
  },
  {
    name: "keeps a 250,000 star out of an uphill hit on a lineman on the last turn of a league match",
    board: () =>
      league(
        priced(
          lastTurn({
            team1Placements: [at(0, [10, 5], { stats: { ST: 3, AV: 8 } })],
            team2Placements: [
              at(0, [11, 5], { stats: { ST: 4, AV: 8 } }),
              FAR_CARRIER,
            ],
          }),
          0,
          [250_000]
        )
      ),
    wants: anyHit,
    refuses: true,
  },
];

export const LEAGUE: CaseGroup = {
  title: "hurts their stars for next week once the result is settled",
  cases: CASES,
};
