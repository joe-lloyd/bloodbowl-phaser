import type { PendingDecision } from "../../../src/headless/protocol";
import type { BlockResultType } from "../../../src/services/BlockResolutionService";
import { PlayerStatus } from "../../../src/types/Player";
import type { PlayerPlacement } from "../../../src/types/Scenario";
import { SkillType } from "../../../src/types/Skills";
import { PositionKeyWord, TraitKeyWord } from "../../../src/types/Player";
import { RosterName } from "../../../src/types/Team";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import {
  type CaseGroup,
  type OptionCase,
  at,
  blockBy,
  board,
  carrierDodges,
  declared,
  dodgesAway,
  ourBlock,
  ourId,
  reach,
  reacts,
  theirId,
} from "./setup";

const S = SkillType;

async function leaperBehind(skills: SkillType[]) {
  const subject = board({
    team1Roster: RosterName.WOOD_ELF,
    team1Placements: [at(0, [12, 5], { hasBall: true, skills })],
    team2Placements: [
      at(0, [18, 5], { status: PlayerStatus.PRONE }),
      at(1, [18, 4]),
      at(2, [18, 6]),
    ],
  });
  const playerId = ourId(subject, 0);
  await subject.execute({ type: "declare-action", playerId, action: "move" });
  for (const x of [13, 14, 15, 16, 17])
    await subject.execute({ type: "move", playerId, path: [{ x, y: 5 }] });
  return subject;
}

const pocket: PlayerPlacement[] = [
  at(0, [18, 4]),
  at(1, [18, 6]),
  at(2, [16, 4]),
  at(3, [16, 6]),
];

function lastTurnScorer() {
  const subject = board({
    turn: 6,
    team1Roster: RosterName.ELVEN_UNION,
    team1Placements: [
      at(0, [12, 5], { hasBall: true, stats: { MA: 4 } }),
      at(1, [12, 7], { stats: { MA: 8 } }),
    ],
    team2Placements: [at(0, [3, 2]), at(1, [3, 9])],
  });
  const turn = subject.ctx.gameService.getState().turn;
  turn.spend = { ...turn.spend, handOffs: 1 };
  return subject;
}

function hailMary() {
  const subject = board({
    turn: 6,
    team1Placements: [
      at(0, [2, 5], {
        hasBall: true,
        stats: { MA: 1, PA: 2 },
        skills: [S.HAIL_MARY_PASS, S.PASS],
      }),
      at(1, [19, 5], { stats: { MA: 6, AG: 2 } }),
    ],
  });
  const turns = subject.ctx.gameService.captureTurnManagerState();
  turns.turnCounts[subject.ctx.teams[1].id] = 6;
  subject.ctx.gameService.restoreTurnManagerState(turns);
  return subject;
}

const longBombTo = (hands: SkillType[]) => () =>
  board({
    team1Roster: RosterName.ELVEN_UNION,
    team1Placements: [
      at(1, [5, 5], {
        hasBall: true,
        stats: { MA: 1, PA: 2 },
        skills: [S.HAIL_MARY_PASS, S.PASS],
      }),
      at(2, [18, 6], { stats: { MA: 8, AG: 2 }, skills: hands }),
    ],
    team2Placements: [at(0, [17, 9]), at(1, [2, 9])],
  });

const blockDice =
  (face: BlockResultType, offer: "proAvailable" | "brawlerAvailable") =>
  (pending: PendingDecision) =>
    pending.type === "block-dice" &&
    pending[offer] === true &&
    pending.options.length === 1 &&
    pending.options[0]?.type === face;

function biteBoard() {
  const subject = board(
    {
      team1Placements: [
        at(0, [10, 5], { skills: [{ type: S.BLOODLUST, parameter: "2+" }] }),
        at(1, [11, 5], { hasBall: true }),
        at(2, [10, 6]),
      ],
      team2Placements: [at(0, [2, 8])],
    },
    7
  );
  const [vampire, carrier, food] = subject.ctx.teams[0].players;
  for (const p of [carrier, food])
    fixtureValue(p).keywords = [TraitKeyWord.THRALL, PositionKeyWord.LINEMAN];
  return { subject, vampire: fixtureValue(vampire).id };
}

async function failedBloodlust() {
  const { subject, vampire } = biteBoard();
  await subject.execute({
    type: "declare-action",
    action: "move",
    playerId: vampire,
  });
  await subject.execute({ type: "use-reaction", accept: false });
  await subject.execute({ type: "end-activation", playerId: vampire });
  return subject;
}

const FAR_CARRIER = at(1, [1, 1], { hasBall: true });

type Extra = Partial<PlayerPlacement>;

const ASSIST_SQUARES = [
  [12, 4],
  [12, 6],
] as const;

const TROLL_SLAYER: Extra = {
  stats: { ST: 3, AV: 8 },
  skills: [S.BLOCK, S.DAUNTLESS],
};

const slayerFacing = (defender: Extra, assists = 0) =>
  board({
    team1Placements: [at(0, [10, 5], TROLL_SLAYER)],
    team2Placements: [
      at(0, [11, 5], defender),
      ...ASSIST_SQUARES.slice(0, assists).map((square, i) => at(i + 2, square)),
      FAR_CARRIER,
    ],
  });

const HORNED_BLOCKER: Extra = {
  stats: { ST: 3, MA: 6, AV: 9 },
  skills: [S.HORNS, S.BLOCK],
};

const REROLL_UNDERRATED =
  "Hard's end-of-turn score puts the board after the re-roll about 0.3 below where playouts to the final whistle end, so it takes the Both Down";

const CASES: OptionCase[] = [
  {
    name: "blocks a stronger player with Dauntless",
    board: () => slayerFacing({ stats: { ST: 4, AV: 10 }, skills: [] }),
    wants: (subject) => declared(ourId(subject, 0), "block"),
  },
  {
    name: "keeps a Dauntless player from blocking a guarded Big Guy",
    board: () =>
      slayerFacing(
        { stats: { ST: 6, AV: 10 }, skills: [S.BLOCK, S.MIGHTY_BLOW] },
        2
      ),
    wants: (subject) => declared(ourId(subject, 0), "block"),
    refuses: true,
  },
  {
    name: "keeps a Dauntless player from blocking an unguarded ST 6 player",
    board: () => slayerFacing({ stats: { ST: 6, AV: 10 }, skills: [] }),
    wants: (subject) => declared(ourId(subject, 0), "block"),
    refuses: true,
  },
  {
    name: "blitzes a stronger player with Horns",
    board: () =>
      board({
        team1Placements: [at(0, [14, 5], HORNED_BLOCKER)],
        team2Placements: [
          at(0, [16, 5], { stats: { ST: 4, AV: 9 }, skills: [] }),
          FAR_CARRIER,
        ],
      }),
    wants: (subject) => declared(ourId(subject, 0), "blitz"),
  },
  {
    name: "jumps a carrier without Leap over a prone player when no walk reaches",
    board: () => leaperBehind([]),
    wants: () => ({ type: "jump", x: 19 }),
  },
  {
    name: "leaps a carrier over a prone player into the end zone",
    board: () => leaperBehind([S.LEAP]),
    wants: () => ({ type: "jump", x: 19 }),
  },
  {
    name: "hops a Pogo carrier out of a pocket",
    board: () =>
      board({
        team1Roster: RosterName.NIGHT_GOBLIN,
        team1Placements: [
          at(0, [17, 5], { hasBall: true }),
          at(2, [15, 8], { status: PlayerStatus.STUNNED }),
        ],
        team2Placements: pocket,
      }),
    wants: (subject) => ({ type: "jump", playerId: ourId(subject, 0), x: 19 }),
  },
  {
    name: "drops the ball with Fumblerooski for a faster team-mate",
    board: lastTurnScorer,
    wants: (subject) => ({ type: "fumblerooski", playerId: ourId(subject, 0) }),
  },
  {
    name: "throws a Hail Mary Pass beyond the Range Ruler on the last turn",
    board: hailMary,
    wants: (subject) => ({
      type: "pass",
      playerId: ourId(subject, 0),
      hailMary: true,
    }),
  },
  {
    name: "throws a Long Bomb to a Diving Catch receiver, who can dive for an inaccurate pass",
    board: longBombTo([S.CATCH, S.DIVING_CATCH, S.NERVES_OF_STEEL]),
    wants: (subject) => declared(ourId(subject, 1), "pass"),
  },
  {
    name: "keeps the ball when the Long Bomb goes to a receiver without Diving Catch",
    board: longBombTo([S.CATCH, S.NERVES_OF_STEEL]),
    wants: (subject) => declared(ourId(subject, 1), "pass"),
    refuses: true,
    plannerOnly:
      "Hard's playouts throw this Long Bomb on main as well; the credit moves only the planner's price here",
  },
  {
    name: "re-rolls a lone Push on their carrier with Pro",
    board: () => reach(ourBlock([S.PRO]), blockDice("push", "proAvailable")),
    wants: () => ({ type: "pro-reroll-block" }),
  },
  {
    name: "re-rolls a lone Both Down with Brawler",
    board: () =>
      reach(ourBlock([S.BRAWLER]), blockDice("both-down", "brawlerAvailable")),
    wants: () => ({ type: "brawler-reroll-block" }),
    gap: { Hard: REROLL_UNDERRATED },
  },
  reacts(
    "wrestles on a Both Down as an attacker without Block",
    { ...ourBlock([S.WRESTLE]), face: "both-down" },
    S.WRESTLE
  ),
  reacts(
    "shadows their carrier who dodges away",
    dodgesAway({ skills: [S.SHADOWING] }),
    S.SHADOWING
  ),
  reacts(
    "dumps the ball off before a big hitter's block",
    {
      setup: {
        activeTeam: "team2",
        team1Placements: [
          at(0, [11, 5], {
            skills: [S.DUMP_OFF],
            stats: { ST: 2, PA: 2 },
            hasBall: true,
          }),
          at(1, [13, 5], { stats: { AG: 2 } }),
        ],
        team2Placements: [at(0, [10, 5], { stats: { ST: 4 } }), at(1, [2, 1])],
      },
      script: blockBy(1),
    },
    S.DUMP_OFF
  ),
  {
    ...reacts(
      "pile drives their scorer it knocked down",
      {
        setup: {
          team1Placements: [
            at(0, [10, 5], { skills: [S.PILE_DRIVER, S.BLOCK] }),
            at(1, [13, 4]),
            at(2, [13, 6]),
          ],
          team2Placements: [
            at(0, [11, 5], {
              stats: { MA: 8, AG: 2, AV: 7 },
              skills: [S.CATCH, S.DODGE, S.SURE_HANDS],
            }),
            at(1, [2, 9]),
          ],
        },
        script: blockBy(0),
        face: "pow",
        followUp: true,
      },
      S.PILE_DRIVER
    ),
    plannerOnly:
      "playouts to the final whistle find no difference between piling on and not (+0.03 ± 0.15), smaller than the noise of Hard at the lab's four samples",
  },
  reacts(
    "hits and runs out of a marker's reach",
    {
      setup: {
        team1Placements: [
          at(0, [10, 5], { skills: [S.HIT_AND_RUN] }),
          at(1, [2, 1]),
        ],
        team2Placements: [
          at(0, [11, 5]),
          at(1, [9, 6]),
          at(2, [17, 9], { hasBall: true }),
        ],
      },
      script: blockBy(0),
      face: "push",
    },
    S.HIT_AND_RUN
  ),
  reacts(
    "runs On the Ball to mark the receiver of a pass",
    {
      setup: {
        activeTeam: "team2",
        team1Placements: [
          at(0, [16, 5], { skills: [S.ON_THE_BALL] }),
          at(1, [2, 1]),
        ],
        team2Placements: [at(0, [8, 5], { hasBall: true }), at(1, [12, 5])],
      },
      script: (subject) => [
        {
          type: "declare-action",
          playerId: theirId(subject, 0),
          action: "pass",
        },
        { type: "pass", playerId: theirId(subject, 0), x: 12, y: 5 },
      ],
    },
    S.ON_THE_BALL
  ),
  {
    name: "bites a Thrall who does not carry the ball after a failed Bloodlust",
    board: failedBloodlust,
    wants: (subject) => ({
      type: "choose-bite-target",
      playerId: ourId(subject, 2),
    }),
  },
  {
    name: "moves a team-mate beside a Really Stupid player before it blocks",
    board: () =>
      board({
        team1Placements: [
          at(0, [8, 5], { skills: [S.REALLY_STUPID], stats: { ST: 5 } }),
          at(1, [5, 5], { stats: { MA: 2 } }),
        ],
        team2Placements: [at(0, [9, 5]), at(1, [18, 1], { hasBall: true })],
      }),
    wants: (subject) => declared(ourId(subject, 1), "move"),
  },
  {
    name: "spends the team re-roll on its carrier's failed dodge",
    board: () =>
      reach(
        carrierDodges({ team1: 1, team2: 0 }, []),
        (pending) =>
          pending.type === "reroll" && pending.sources.includes("team")
      ),
    wants: () => ({ type: "use-reroll", accept: true }),
  },
];

export const SKILLS: CaseGroup = {
  title: "chooses every skill and rule option",
  cases: CASES,
};
