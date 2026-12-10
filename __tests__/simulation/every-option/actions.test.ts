import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../../src/types/GameState";
import { DesperateMeasure } from "../../../src/game/inducements/desperateMeasures";
import { PlayerStatus } from "../../../src/types/Player";
import type { PlayerPlacement } from "../../../src/types/Scenario";
import { SkillType } from "../../../src/types/Skills";
import { RosterName } from "../../../src/types/Team";
import { createLineupTeam } from "../../../src/simulation/lineups";
import { stabilizeIds } from "../../../src/headless/createHeadlessGame";
import { freshSpend } from "../../../src/game/rules/turnSpend";
import {
  type MatchFormat,
  SEVENS_FORMAT,
} from "../../../src/game/variants/activeMatch";
import {
  type OptionCase,
  at,
  board,
  declared,
  optionSuite,
  ourId,
} from "./harness";

const S = SkillType;
const FAR_CARRIER = at(1, [1, 1], { hasBall: true });

const hitter = (skills: SkillType[], ST = 3) =>
  at(0, [10, 5], { stats: { ST }, skills });

const BLOCKER = at(0, [11, 5], { stats: { ST: 4, AV: 9 }, skills: [S.BLOCK] });

interface Hit {
  skills: SkillType[];
  ST?: number;
  target?: PlayerPlacement;
}

const hitBy =
  ({ skills, ST = 3, target = BLOCKER }: Hit) =>
  () =>
    board({
      team1Placements: [hitter(skills, ST)],
      team2Placements: target.hasBall ? [target] : [target, FAR_CARRIER],
    });

function lastTurnOfMatch(subject: HeadlessGame) {
  subject.ctx.gameService.seedTurnCounts(6);
  subject.ctx.gameService.getState().turn.isHalf2 = true;
  return subject;
}

function blitzSpent(subject: HeadlessGame) {
  subject.ctx.gameService.getState().turn.spend = {
    ...freshSpend(),
    blitzed: [subject.ctx.teams[1].id],
  };
  return subject;
}

const wardancer = (square: readonly [number, number]) =>
  at(0, square, { stats: { ST: 3, AV: 8 }, skills: [S.DODGE, S.BLOCK] });

const replaces = (action: string, hit: Hit): OptionCase => ({
  name: `declares ${action} on a stronger blocker`,
  board: hitBy(hit),
  wants: (subject) => declared(ourId(subject, 0), action),
});

const VAMPIRES = [
  [7, 4],
  [11, 1],
  [10, 2],
  [12, 4],
  [12, 1],
  [14, 6],
  [9, 6],
] as const;
const UNION = [
  [10, 0],
  [6, 0],
  [14, 0],
  [12, 2],
  [8, 3],
  [15, 5],
  [5, 7],
] as const;

const sidelineCarrier = () =>
  new HeadlessGame({
    seed: 1,
    teams: [
      stabilizeIds(createLineupTeam(RosterName.VAMPIRE, "Home", 1), "team1"),
      stabilizeIds(
        createLineupTeam(RosterName.ELVEN_UNION, "Away", 2),
        "team2"
      ),
    ],
    scenario: {
      id: "every-option-gaze",
      name: "Gaze the sideline carrier",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 3,
        teamRerolls: { team1: 0, team2: 0 },
        team1Placements: VAMPIRES.map((square, i) => at(i, square)),
        team2Placements: UNION.map((square, i) =>
          at(i, square, i === 0 ? { hasBall: true } : {})
        ),
      },
    },
  });

const BOMBER = at(0, [9, 5], {
  stats: { MA: 5, ST: 1, AG: 3, PA: 4, AV: 6 },
  skills: [S.BOMBARDIER, S.STUNTY],
});

function lastTurnPunt() {
  const subject = board({
    turn: 6,
    team1Placements: [
      at(0, [14, 5], { skills: [S.PUNT], stats: { MA: 2, PA: 0 } }),
      ...[4, 5, 6].map((y, i) => at(i + 1, [19, y], { stats: { AG: 2 } })),
    ],
    ballPosition: { x: 14, y: 5 },
  });
  subject.ctx.gameService.seedTurnCounts(6);
  subject.ctx.gameService.getState().turn.spend = {
    ...freshSpend(),
    blitzed: [],
    fouled: [],
    passes: 1,
    handOffs: 1,
  };
  return subject;
}

const dirtyBigGuy = (format: MatchFormat) => () =>
  board(
    {
      team1Roster: RosterName.SNOTLING,
      team1Placements: [
        at(0, [10, 5], {
          skills: [S.DIRTY_PLAYER, S.JUGGERNAUT, S.MIGHTY_BLOW, S.STAND_FIRM],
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

function razzleBoard() {
  const subject = board({
    turn: 6,
    measures: { team1: [DesperateMeasure.RAZZLE_DAZZLE] },
    team1Placements: [at(0, [8, 5], { stats: { ST: 4 } })],
    team2Placements: [at(0, [9, 5]), at(1, [11, 7])],
  });
  subject.ctx.gameService.seedTurnCounts(6);
  subject.ctx.gameService.getState().turn.isHalf2 = true;
  return subject;
}

const CASES: OptionCase[] = [
  {
    name: "runs a carrier into the end zone",
    board: () =>
      board({
        turn: 6,
        team1Placements: [at(0, [15, 5], { hasBall: true, stats: { MA: 6 } })],
      }),
    wants: (subject) => declared(ourId(subject, 0), "move"),
  },
  {
    name: "blocks the carrier beside it once the Blitz is spent",
    board: () =>
      blitzSpent(
        board({
          team1Placements: [
            at(0, [10, 5], { stats: { ST: 4 }, skills: [S.BLOCK] }),
          ],
          team2Placements: [
            at(0, [11, 5], { hasBall: true, stats: { ST: 2 } }),
          ],
        })
      ),
    wants: (subject) => declared(ourId(subject, 0), "block"),
  },
  {
    name: "blitzes a carrier two squares away",
    board: () =>
      board({
        team1Placements: [
          at(0, [10, 5], { stats: { ST: 4 }, skills: [S.BLOCK] }),
        ],
        team2Placements: [at(0, [12, 5], { hasBall: true, stats: { ST: 2 } })],
      }),
    wants: (subject) => declared(ourId(subject, 0), "blitz"),
  },
  {
    name: "passes to a receiver in the end zone on the last turn",
    board: () =>
      board({
        turn: 6,
        team1Placements: [
          at(0, [10, 5], {
            hasBall: true,
            stats: { MA: 1, PA: 2 },
            skills: [S.PASS],
          }),
          at(1, [19, 5], { stats: { AG: 2 }, skills: [S.CATCH] }),
        ],
      }),
    wants: (subject) => declared(ourId(subject, 0), "pass"),
  },
  {
    name: "hands off to a fast team-mate who can score on the last turn",
    board: () =>
      board({
        turn: 6,
        team1Placements: [
          at(0, [10, 5], { hasBall: true, stats: { MA: 1 } }),
          at(1, [11, 5], { stats: { MA: 8, AG: 2 }, skills: [S.CATCH] }),
        ],
      }),
    wants: (subject) => declared(ourId(subject, 0), "handoff"),
  },
  {
    name: "fouls a prone opponent on the last turn of the match",
    board: () =>
      lastTurnOfMatch(
        board({
          turn: 6,
          team1Roster: RosterName.ORC,
          team1Placements: [at(0, [9, 5])],
          team2Placements: [
            at(0, [10, 5], {
              status: PlayerStatus.PRONE,
              stats: { AV: 8 },
              skills: [],
            }),
            at(1, [19, 1], { hasBall: true }),
          ],
        })
      ),
    wants: (subject) => declared(ourId(subject, 0), "foul"),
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
  {
    name: "secures the ball on the last turn when scoring is out of reach",
    board: () =>
      board({
        turn: 6,
        team1Placements: [at(0, [3, 5], { stats: { AG: 5, MA: 6 } })],
        team2Placements: [at(0, [15, 8])],
        ballPosition: { x: 6, y: 5 },
      }),
    wants: (subject) => declared(ourId(subject, 0), "secureBall"),
  },
  {
    name: "uses Multiple Block on two weak opponents",
    board: () =>
      board({
        team1Placements: [hitter([S.MULTIPLE_BLOCK, S.BLOCK], 7)],
        team2Placements: [
          at(0, [11, 5], { stats: { ST: 1 } }),
          at(1, [10, 6], { stats: { ST: 1 } }),
        ],
        ballPosition: { x: 1, y: 1 },
      }),
    wants: (subject) => declared(ourId(subject, 0), "multipleBlock"),
  },
  {
    name: "punts to team-mates in the end zone when nothing else can score",
    board: lastTurnPunt,
    wants: (subject) => declared(ourId(subject, 0), "punt"),
  },
  {
    name: "stabs their armoured carrier about to score",
    board: () =>
      board({
        team1Placements: [
          at(0, [2, 5], { stats: { ST: 2 }, skills: [S.STAB, S.DODGE] }),
        ],
        team2Placements: [
          at(0, [3, 5], {
            stats: { ST: 4, AV: 7 },
            skills: [S.BLOCK],
            hasBall: true,
          }),
        ],
      }),
    wants: (subject) => declared(ourId(subject, 0), "stab"),
  },
  replaces("chainsaw", { skills: [S.CHAINSAW] }),
  replaces("breatheFire", { skills: [S.BREATHE_FIRE] }),
  replaces("vomit", {
    skills: [S.PROJECTILE_VOMIT, S.MIGHTY_BLOW],
    ST: 5,
    target: wardancer([11, 5]),
  }),
  replaces("chomp", {
    skills: [S.MONSTROUS_MOUTH],
    target: at(0, [11, 5], {
      stats: { ST: 4 },
      skills: [S.BLOCK],
      hasBall: true,
    }),
  }),
  {
    name: "blitzes with Projectile Vomit at a Wardancer two squares away",
    board: hitBy({
      skills: [S.PROJECTILE_VOMIT, S.MIGHTY_BLOW],
      ST: 5,
      target: wardancer([12, 5]),
    }),
    wants: (subject) =>
      declared(ourId(subject, 0), "blitz", { blockReplacement: "vomit" }),
  },
  {
    name: "gazes the sideline carrier before the blitz",
    board: sidelineCarrier,
    wants: () => declared("team1-player-2", "gaze"),
  },
  {
    name: "bombs a prone opponent beside a team-mate",
    board: () =>
      board({
        team1Placements: [BOMBER],
        team2Placements: [
          at(0, [19, 9], { hasBall: true }),
          at(1, [12, 5], { status: PlayerStatus.PRONE }),
          at(2, [13, 5]),
        ],
      }),
    wants: (subject) => declared(ourId(subject, 0), "throwBomb"),
  },
  {
    name: "swings a Fanatic standing next to three opponents",
    board: () =>
      board({
        team1Roster: RosterName.GOBLIN,
        team1Placements: [
          at(6, [10, 5]),
          at(1, [2, 9], { status: PlayerStatus.STUNNED }),
        ],
        team2Placements: [
          at(0, [11, 4]),
          at(1, [11, 5]),
          at(2, [11, 6]),
          at(3, [18, 1], { hasBall: true }),
        ],
      }),
    wants: () => ({ type: "declare-action", action: "ballAndChain" }),
  },
  {
    name: "takes a second action with Razzle-Dazzle in the last turn of the match",
    board: razzleBoard,
    wants: (subject) =>
      declared(ourId(subject, 0), "block", { razzleDazzle: true }),
  },
];

optionSuite("declares every action", CASES);
