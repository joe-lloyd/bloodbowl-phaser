import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { PlayerStatus } from "../../../src/types/Player";
import { RosterName } from "../../../src/types/Team";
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
];

export const FOULS: CaseGroup = {
  title: "Fouls priced by the players they trade",
  cases: CASES,
};
