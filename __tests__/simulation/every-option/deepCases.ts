import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type { PlayerPlacement } from "../../../src/types/Scenario";
import { SkillType } from "../../../src/types/Skills";
import { RosterName } from "../../../src/types/Team";
import { cornersHeld, readBoard } from "../../../src/simulation/ai/board";
import { type CaseGroup, type OptionCase, at, board, ourId } from "./setup";

const S = SkillType;

const THROWER = {
  stats: { MA: 6, ST: 3, AG: 2, PA: 2, AV: 8 },
  skills: [S.PASS],
};
const ELF_CATCHER = {
  stats: { MA: 8, ST: 3, AG: 2, PA: 4, AV: 8 },
  skills: [S.CATCH],
};
const LINEMAN = { stats: { MA: 6, ST: 3, AG: 2, PA: 4, AV: 8 }, skills: [] };
const NO_PASS = { stats: { MA: 6, ST: 3, AG: 3, PA: 0, AV: 8 }, skills: [] };
const GOBLIN = {
  stats: { MA: 6, ST: 2, AG: 3, PA: 4, AV: 8 },
  skills: [S.DODGE, S.STUNTY, S.RIGHT_STUFF],
};
const TROLL = {
  stats: { MA: 4, ST: 5, AG: 5, PA: 5, AV: 10 },
  skills: [S.THROW_TEAM_MATE, S.MIGHTY_BLOW],
};
const OPPONENT = { stats: { MA: 6, ST: 3, AG: 3, PA: 4, AV: 9 }, skills: [] };

const THEIR_LINE_X = 10;

const theirLine = [
  [10, 4],
  [10, 6],
  [10, 8],
  [9, 10],
  [15, 6],
].map(([x = 0, y = 0], index) => at(index, [x, y], OPPONENT));

async function carrierActed(subject: HeadlessGame) {
  const id = ourId(subject, 0);
  await subject.execute({
    type: "declare-action",
    playerId: id,
    action: "move",
  });
  await subject.execute({ type: "end-activation", playerId: id });
  return subject;
}

const drive = (ours: PlayerPlacement[], roster?: RosterName) => () =>
  carrierActed(
    board({
      ...(roster && { team1Roster: roster }),
      team1Placements: ours,
      team2Placements: theirLine,
    })
  );

const crew = (kind: Partial<PlayerPlacement>) =>
  [
    [1, 3],
    [1, 7],
    [5, 7],
  ].map(([x = 0, y = 0], index) => at(2 + index, [x, y], kind));

const cage = (kind: Partial<PlayerPlacement>) =>
  [
    [1, 4],
    [1, 6],
    [3, 4],
    [3, 6],
  ].map(([x = 0, y = 0], index) => at(3 + index, [x, y], kind));

const placed = (subject: HeadlessGame, index: number) => {
  const board = readBoard(subject, subject.ctx.teams[0].id);
  const id = ourId(subject, index);
  return { board, player: board.ours.find((p) => p.id === id) };
};

const pastTheirLine = (index: number) => (subject: HeadlessGame) =>
  (placed(subject, index).player?.gridPosition.x ?? 0) > THEIR_LINE_X;

const deepAndCaged = (subject: HeadlessGame) => {
  const { board, player } = placed(subject, 0);
  const corners = player ? cornersHeld(board.ours, player.gridPosition) : 0;
  return pastTheirLine(1)(subject) && corners >= 3;
};

const endTurn = () => ({ type: "end-turn" });

const passer = { hasBall: true as const, ...THROWER };

const runner = (skills: SkillType[]) => ({
  stats: { MA: 7, ST: 3, AG: 3, PA: 4, AV: 8 },
  skills,
});

const steadiness = (skills: SkillType[]) =>
  drive([
    at(0, [2, 5], passer),
    at(1, [6, 1], runner([])),
    at(2, [7, 0], runner(skills)),
    ...cage({ stats: { ...LINEMAN.stats, AG: 4 }, skills: [] }),
  ]);

const goblins = drive(
  [
    at(0, [7, 5], { hasBall: true, ...GOBLIN }),
    at(1, [7, 1], { ...GOBLIN, skills: [...GOBLIN.skills, S.CATCH] }),
    at(2, [6, 5], TROLL),
    at(3, [5, 3], GOBLIN),
    at(4, [5, 7], GOBLIN),
    at(5, [8, 7], GOBLIN),
  ],
  RosterName.GOBLIN
);

const CASES: OptionCase[] = [
  {
    name: "sends an Elf catcher deep past their line while the others cage the carrier",
    board: drive([
      at(0, [2, 5], passer),
      at(1, [7, 1], ELF_CATCHER),
      ...crew(LINEMAN),
    ]),
    wants: endTurn,
    ends: deepAndCaged,
  },
  {
    name: "goes deep for a thrower the carrier hands off to",
    board: drive([
      at(0, [2, 5], { hasBall: true, ...NO_PASS }),
      at(1, [7, 1], ELF_CATCHER),
      at(2, [1, 5], THROWER),
      ...cage(NO_PASS),
    ]),
    wants: endTurn,
    ends: pastTheirLine(1),
  },
  {
    name: "sends the Nerves of Steel runner deep, where he still catches when marked",
    board: steadiness([S.NERVES_OF_STEEL]),
    wants: endTurn,
    ends: pastTheirLine(2),
  },
  {
    name: "leaves the same runner without Nerves of Steel behind his team-mate",
    board: steadiness([]),
    wants: endTurn,
    ends: pastTheirLine(2),
    refuses: true,
  },
  {
    name: "keeps a Catch Goblin home when the Troll beside the carrier can throw him in",
    board: goblins,
    wants: endTurn,
    ends: pastTheirLine(1),
    refuses: true,
  },
  {
    name: "does not go deep when nobody can pass the ball there",
    board: drive([
      at(0, [2, 5], { hasBall: true, ...NO_PASS }),
      at(1, [7, 1], { ...ELF_CATCHER, stats: { ...ELF_CATCHER.stats, PA: 0 } }),
      ...crew(NO_PASS),
    ]),
    wants: endTurn,
    ends: pastTheirLine(1),
    refuses: true,
  },
];

export const DEEP: CaseGroup = { title: "Deep scoring threat", cases: CASES };
