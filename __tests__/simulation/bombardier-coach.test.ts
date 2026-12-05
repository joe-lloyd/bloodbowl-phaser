import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type HeadlessCommand } from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { PlayerStatus } from "../../src/types/Player";
import { type PlayerPlacement } from "../../src/types/Scenario";
import { SkillType, getSkill } from "../../src/types/Skills";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { createCoachRng } from "../../src/simulation/rng";
import { context } from "../../src/simulation/ai/activationContext";
import { readBoard } from "../../src/simulation/ai/board";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import {
  bombShortlist,
  bombValue,
} from "../../src/simulation/ai/bombActivations";
import { shortThrowAims } from "../../src/game/rules/throwTeammate";
import { fixtureValue } from "../../src/testing/fixtureValue";

const BOMBER = "team1-player-1";
const coach = createPlannerCoach();

const bomber: PlayerPlacement = {
  playerIndex: 0,
  x: 9,
  y: 5,
  stats: { MA: 5, ST: 1, AG: 3, PA: 4, AV: 6 },
  skills: [SkillType.BOMBARDIER, SkillType.STUNTY],
};

const SCORING_CARRIER: PlayerPlacement = {
  playerIndex: 0,
  x: 1,
  y: 1,
  hasBall: true,
};

const DEEP_CARRIER: PlayerPlacement = {
  playerIndex: 0,
  x: 19,
  y: 9,
  hasBall: true,
};

const TROLL = { MA: 4, ST: 5, AG: 5, PA: 5, AV: 10 };

const player = (
  playerIndex: number,
  [x, y]: [number, number],
  extra: Partial<PlayerPlacement> = {}
): PlayerPlacement => ({ playerIndex, x, y, ...extra });

const prone = { status: PlayerStatus.PRONE };

function game(
  ours: PlayerPlacement[],
  theirs: PlayerPlacement[]
): HeadlessGame {
  return new HeadlessGame({
    seed: 1,
    scenario: {
      id: "bombardier-coach",
      name: "Bombardier choices",
      description: "",
      setup: {
        team1Placements: ours,
        team2Placements: theirs,
        activeTeam: "team1",
        turn: 3,
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        teamRerolls: { team1: 0, team2: 0 },
      },
    },
  });
}

async function decide(subject: HeadlessGame) {
  const point = await enumerateDecision(subject, null);
  const choice = await coach.choose({
    game: subject,
    snapshot: subject.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const command = fixtureValue(point.candidates[choice.index]).commands[0];
  const response = await subject.execute(command);
  expect(response.ok, JSON.stringify(command)).toBe(true);
  return { command, note: choice.note };
}

async function choose(subject: HeadlessGame): Promise<HeadlessCommand> {
  const { command } = await decide(subject);
  return command;
}

async function bombs(subject: HeadlessGame): Promise<HeadlessCommand[]> {
  return [await choose(subject), await choose(subject)];
}

const thrownAt = (x: number, y: number): HeadlessCommand[] => [
  { type: "declare-action", playerId: BOMBER, action: "throwBomb" },
  { type: "throw-bomb", throwerId: BOMBER, x, y },
];

const bomberMoves: HeadlessCommand = {
  type: "declare-action",
  playerId: BOMBER,
  action: "move",
};

const cage = (front: PlayerPlacement[], ours: PlayerPlacement[] = []) =>
  game(
    [bomber, ...ours],
    [
      player(0, [13, 5], { hasBall: true }),
      player(1, [12, 4]),
      player(2, [14, 4]),
      player(3, [12, 6]),
      player(4, [14, 6]),
      ...front,
    ]
  );

const ring = (ours: PlayerPlacement[]) =>
  game(
    [bomber, ...ours],
    [
      SCORING_CARRIER,
      player(1, [10, 4]),
      player(2, [10, 5]),
      player(3, [10, 6]),
    ]
  );

const proneBeside = (carrier: PlayerPlacement) =>
  game([bomber], [carrier, player(1, [12, 5], prone), player(2, [13, 5])]);

const standingPair = (carrier: PlayerPlacement) =>
  game([bomber], [carrier, player(1, [12, 5]), player(2, [13, 5])]);

const twoManGap = (carrier: PlayerPlacement, ours: PlayerPlacement[] = []) =>
  game([bomber, ...ours], [carrier, player(1, [12, 4]), player(2, [12, 6])]);

const loneTroll = (carrier: PlayerPlacement, ours: PlayerPlacement[] = []) =>
  game([bomber, ...ours], [carrier, player(1, [12, 5], { stats: TROLL })]);

describe("the computer coach's Bombardier", () => {
  it("aims at a prone opponent beside a team-mate, where nobody can catch the bomb", async () => {
    expect(await bombs(proneBeside(DEEP_CARRIER))).toEqual(thrownAt(12, 5));
  });

  it("aims beside the pair once he stands, because he would catch it", async () => {
    expect(await bombs(standingPair(DEEP_CARRIER))).toEqual(thrownAt(12, 4));
  });

  it("aims one square short of a two-man gap, where neither opponent can intercept", async () => {
    expect(await bombs(twoManGap(DEEP_CARRIER))).toEqual(thrownAt(11, 5));
  });

  it("still bombs the gap with a team-mate in it, because the blast's two opponents outweigh him", async () => {
    const subject = twoManGap(DEEP_CARRIER, [player(1, [12, 5])]);
    expect(await bombs(subject)).toEqual(thrownAt(11, 5));
  });

  it.each([
    ["a prone opponent beside a team-mate", proneBeside],
    ["a standing pair", standingPair],
    ["a two-man gap", twoManGap],
    ["a lone Troll", loneTroll],
  ])(
    "runs to mark a carrier one step from scoring instead of bombing %s away from the ball",
    async (_, board) => {
      expect(await decide(board(SCORING_CARRIER))).toEqual({
        command: bomberMoves,
        note: "moves to mark (Rush: 2+, Rush: 2+)",
      });
    }
  );

  it("aims between himself and a caged carrier", async () => {
    expect(await bombs(cage([]))).toEqual(thrownAt(12, 5));
  });

  it("aims beside the carrier when a cage player stands between them", async () => {
    expect(await bombs(cage([player(5, [12, 5])]))).toEqual(thrownAt(13, 4));
  });

  it("bombs the cage before his team-mates move, so they can react to where the ball goes", async () => {
    const subject = cage([], [player(1, [10, 2]), player(2, [10, 8])]);
    expect(await bombs(subject)).toEqual(thrownAt(12, 5));
  });

  it("lets team-mates too far away to react move before the cage bomb, so a fumble cannot cost their moves", async () => {
    const subject = cage([], [player(1, [2, 1]), player(2, [2, 9])]);
    expect(await choose(subject)).toEqual({
      type: "declare-action",
      playerId: "team1-player-2",
      action: "move",
    });
  });

  it("does not bomb a lone Troll his team-mates are touching", async () => {
    const subject = loneTroll(DEEP_CARRIER, [
      player(1, [11, 5]),
      player(2, [13, 5]),
    ]);
    expect(await choose(subject)).toEqual(bomberMoves);
  });

  it("bombs the same Troll, who catches only on a 5+, when nobody of his touches him", async () => {
    expect(await bombs(loneTroll(DEEP_CARRIER))).toEqual(thrownAt(12, 5));
  });

  it("throws from inside a three-man mark, because a fumble still blasts all three markers", async () => {
    expect(await bombs(ring([]))).toEqual(thrownAt(11, 5));
  });

  it("does not throw from that mark with two team-mates beside him to share a fumble", async () => {
    expect(await choose(ring([player(1, [8, 4]), player(2, [8, 6])]))).toEqual({
      type: "declare-action",
      playerId: "team1-player-3",
      action: "move",
    });
  });
});

interface StudyBoard {
  name: string;
  bomber: { x: number; y: number };
  ours: PlayerPlacement[];
  theirs: PlayerPlacement[];
}

const line = (...squares: [number, number][]) =>
  squares.map((at, i) => player(i + 1, at));

const STUDY_BOARDS: StudyBoard[] = [
  {
    name: "lone-standing",
    bomber: { x: 5, y: 5 },
    ours: [],
    theirs: line([8, 5]),
  },
  {
    name: "lone-prone",
    bomber: { x: 5, y: 5 },
    ours: [],
    theirs: [player(1, [8, 5], prone)],
  },
  {
    name: "pair-gap",
    bomber: { x: 5, y: 5 },
    ours: [],
    theirs: line([8, 4], [8, 6]),
  },
  {
    name: "scrimmage",
    bomber: { x: 5, y: 5 },
    ours: line([7, 4], [7, 5], [7, 6]),
    theirs: line([8, 4], [8, 5], [8, 6]),
  },
  {
    name: "cage",
    bomber: { x: 8, y: 5 },
    ours: [],
    theirs: [
      player(0, [12, 5], { hasBall: true }),
      ...line([11, 4], [13, 4], [11, 6], [13, 6]),
    ],
  },
  {
    name: "corridor",
    bomber: { x: 5, y: 5 },
    ours: [],
    theirs: line([9, 4], [9, 6], [7, 5]),
  },
];

const LINEMAN = { MA: 6, ST: 3, AG: 3, PA: 4, AV: 9 };

const lineman = (p: PlayerPlacement) => ({ ...p, stats: LINEMAN });

function studyGame({ bomber: at, ours, theirs }: StudyBoard): HeadlessGame {
  const subject = game(
    [{ ...bomber, ...at }, ...ours.map((p) => lineman(p))],
    theirs.map((p) => lineman(p))
  );
  for (const team of subject.ctx.teams)
    for (const p of team.players)
      p.skills = p.id === BOMBER ? [getSkill(SkillType.BOMBARDIER)] : [];
  return subject;
}

const named = (s: { x: number; y: number }) => `${String(s.x)},${String(s.y)}`;

describe("the fast bomb shortlist", () => {
  it.each(STUDY_BOARDS)(
    "holds the exact best aim on the $name study board",
    (board) => {
      const board_ = readBoard(studyGame(board), "team1");
      const thrower = fixtureValue(board_.ours.find((p) => p.id === BOMBER));
      const c = context({
        board: board_,
        w: DEFAULT_WEIGHTS,
        available: new Map([[BOMBER, new Set(["throwBomb" as const])]]),
      });
      const exact = shortThrowAims(thrower.gridPosition)
        .map((aim) => ({ aim, value: bombValue(c, thrower, aim) }))
        .sort((a, b) => b.value - a.value);
      const best = named(fixtureValue(exact[0]).aim);
      expect(bombShortlist(c, thrower).map((aim) => named(aim))).toContain(
        best
      );
    }
  );
});
