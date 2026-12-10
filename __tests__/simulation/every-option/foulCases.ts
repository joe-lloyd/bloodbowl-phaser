import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { PlayerStatus } from "../../../src/types/Player";
import { RosterName } from "../../../src/types/Team";
import { SkillType } from "../../../src/types/Skills";
import {
  type MatchFormat,
  SEVENS_FORMAT,
} from "../../../src/game/variants/activeMatch";
import {
  type CaseGroup,
  type OptionCase,
  at,
  board,
  declared,
  ourId,
} from "./setup";

const BEACH = { gameType: "beach-bowl", venue: "beach" } as const;

const LINEMAN = 4;

function secondHalf(subject: HeadlessGame) {
  subject.ctx.gameService.seedTurnCounts(3);
  subject.ctx.gameService.getState().turn.isHalf2 = true;
  return subject;
}

const lastToAct = (roster: RosterName) => () =>
  secondHalf(
    board(
      {
        team1Roster: roster,
        team1Placements: [at(LINEMAN, [9, 5])],
        team2Placements: [
          at(3, [10, 5], {
            status: PlayerStatus.PRONE,
            stats: { ST: 4, AV: 8 },
          }),
          at(0, [19, 1]),
        ],
      },
      1,
      BEACH
    )
  );

const dirtyBigGuy = (format: MatchFormat) => () =>
  board(
    {
      team1Roster: RosterName.SNOTLING,
      team1Placements: [
        at(0, [10, 5], {
          skills: [
            SkillType.DIRTY_PLAYER,
            SkillType.JUGGERNAUT,
            SkillType.MIGHTY_BLOW,
            SkillType.STAND_FIRM,
          ],
        }),
      ],
      team2Placements: [
        at(0, [11, 5], {
          status: PlayerStatus.PRONE,
          stats: { AV: 8 },
          skills: [],
        }),
        at(1, [3, 1], { hasBall: true }),
      ],
    },
    1,
    format
  );

const fouls = (subject: HeadlessGame) =>
  declared(ourId(subject, LINEMAN), "foul");

const CASES: OptionCase[] = [
  {
    name: "a 15,000 Snotling fouls a strong opponent on the beach rather than end the turn",
    board: lastToAct(RosterName.SNOTLING),
    wants: fouls,
  },
  {
    name: "a 45,000 Night Goblin ends the turn where the sand would cost it more than the foul gains",
    board: lastToAct(RosterName.NIGHT_GOBLIN),
    wants: fouls,
    refuses: true,
  },
  {
    name: "a 65,000 Union Lineman ends the turn rather than risk the referee and the sand",
    board: lastToAct(RosterName.ELVEN_UNION),
    wants: fouls,
    refuses: true,
  },
  {
    name: "fouls with a Dirty Player big guy where no referee watches",
    board: dirtyBigGuy({ gameType: "gutter-bowl", venue: "gutter-street" }),
    wants: (subject) => declared(ourId(subject, 0), "foul"),
  },
  {
    name: "keeps a Dirty Player big guy from fouling where the referee would send him off",
    board: dirtyBigGuy(SEVENS_FORMAT),
    wants: (subject) => declared(ourId(subject, 0), "foul"),
    refuses: true,
  },
];

export const FOULS: CaseGroup = {
  title: "Fouls priced by the players they trade",
  cases: CASES,
};
