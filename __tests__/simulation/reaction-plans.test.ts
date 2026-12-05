import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type {
  HeadlessCommand,
  PendingDecision,
} from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import type { PlayerPlacement, ScenarioSetup } from "../../src/types/Scenario";
import { SkillType } from "../../src/types/Skills";
import { RosterName } from "../../src/types/Team";
import type { BlockResultType } from "../../src/services/BlockResolutionService";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { createCoachRng } from "../../src/simulation/rng";
import { fixtureValue } from "../../src/testing/fixtureValue";

const SEEDS = 400;

type Setup = Pick<ScenarioSetup, "team1Placements" | "team2Placements"> &
  Partial<ScenarioSetup>;

function match(setup: Setup, seed: number): HeadlessGame {
  return new HeadlessGame({
    seed,
    scenario: {
      id: "reaction-plans",
      name: "Reaction choices",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 3,
        teamRerolls: { team1: 0, team2: 0 },
        ...setup,
      },
    },
  });
}

const id = (subject: HeadlessGame, team: 0 | 1) =>
  fixtureValue(subject.ctx.teams[team].players[0]).id;

async function coachAnswer(
  subject: HeadlessGame,
  coach = createPlannerCoach()
): Promise<HeadlessCommand> {
  const point = await enumerateDecision(subject, null);
  const choice = await coach.choose({
    game: subject,
    snapshot: subject.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  return fixtureValue(point.candidates[choice.index]).commands[0];
}

type Script = (subject: HeadlessGame) => HeadlessCommand[];
type Wanted = (pending: PendingDecision) => boolean;

interface Plan {
  setup: Setup;
  script: Script;
  face?: BlockResultType;
  followUp?: boolean;
}

function blockDice(
  pending: Extract<PendingDecision, { type: "block-dice" }>,
  face: BlockResultType | undefined
): HeadlessCommand | null {
  if (pending.choiceStage === "attacker-reroll")
    return { type: "keep-block-dice", attackerId: pending.attackerId };
  const index = pending.options.findIndex((o) => o.type === face);
  return index === -1 ? null : { type: "choose-block-result", index };
}

function scripted(pending: PendingDecision, plan: Plan): HeadlessCommand | null {
  if (pending.type === "block-dice") return blockDice(pending, plan.face);
  if (pending.type === "follow-up")
    return { type: "choose-follow-up", followUp: plan.followUp ?? false };
  if (pending.type === "reroll") return { type: "use-reroll", accept: false };
  if (pending.type !== "push-direction") return null;
  const [square] = pending.options;
  return square ? { type: "choose-push-direction", ...square } : null;
}

async function offered(subject: HeadlessGame, plan: Plan, wanted: Wanted) {
  let pending: PendingDecision | null = null;
  for (const command of plan.script(subject)) {
    const response = await subject.execute(command);
    if (!response.ok) return false;
    pending = response.pendingDecision;
  }
  for (let step = 0; step < 12 && pending; step++) {
    if (wanted(pending)) return true;
    const command = scripted(pending, plan);
    if (!command) return false;
    const response = await subject.execute(command);
    if (!response.ok) return false;
    pending = response.pendingDecision;
  }
  return false;
}

async function reach(plan: Plan, wanted: Wanted): Promise<HeadlessGame> {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const subject = match(plan.setup, seed);
    if (await offered(subject, plan, wanted)) return subject;
  }
  throw new Error("No seed reached the offer");
}

const reaction =
  (skill: SkillType): Wanted =>
  (pending) =>
    pending.type === "reaction" && pending.skill === skill;

const answer = (accept: boolean) => ({ type: "use-reaction", accept });

const at = (playerIndex: number, x: number, y: number): PlayerPlacement => ({
  playerIndex,
  x,
  y,
});

const move =
  (to: { x: number; y: number }): Script =>
  (subject) => [
    { type: "declare-action", playerId: id(subject, 0), action: "move" },
    { type: "move", playerId: id(subject, 0), path: [to] },
  ];

const block: Script = (subject) => [
    { type: "declare-action", playerId: id(subject, 0), action: "block" },
    {
      type: "block",
      attackerId: id(subject, 0),
      defenderId: id(subject, 1),
    },
];

describe("Shadowing", () => {
  const shadower: PlayerPlacement = { ...at(0, 11, 5), skills: [SkillType.SHADOWING] };

  it("follows their carrier who dodges away", async () => {
    const subject = await reach(
      {
        setup: {
          team1Placements: [{ ...at(0, 10, 5), hasBall: true }, at(1, 15, 9)],
          team2Placements: [shadower, at(1, 2, 1)],
        },
        script: move({ x: 9, y: 5 }),
      },
      reaction(SkillType.SHADOWING)
    );
    expect(await coachAnswer(subject)).toEqual(answer(true));
  });

  it("stays a cage corner of our own carrier", async () => {
    const subject = await reach(
      {
        setup: {
          team1Placements: [at(0, 10, 5), at(1, 15, 9)],
          team2Placements: [shadower, { ...at(1, 12, 6), hasBall: true }],
        },
        script: move({ x: 9, y: 5 }),
      },
      reaction(SkillType.SHADOWING)
    );
    expect(await coachAnswer(subject)).toEqual(answer(false));
  });
});

describe("Dump-Off", () => {
  const passer: PlayerPlacement = { ...at(0, 11, 5),
    skills: [SkillType.DUMP_OFF],
    stats: { ST: 2, PA: 2 },
    hasBall: true,
  };
  const receiver: PlayerPlacement = { ...at(1, 13, 5), stats: { AG: 2 } };
  const dumpOff = (blocker: PlayerPlacement): Plan => ({
    setup: {
      team1Placements: [blocker, at(1, 2, 1)],
      team2Placements: [passer, receiver],
    },
    script: block,
  });

  it("passes the ball off before a big hitter's block", async () => {
    const subject = await reach(
      dumpOff({ ...at(0, 10, 5), stats: { ST: 4 } }),
      reaction(SkillType.DUMP_OFF)
    );
    expect(await coachAnswer(subject)).toEqual(answer(true));
  });

  it("keeps the ball against a weak block", async () => {
    const subject = await reach(
      dumpOff({ ...at(0, 10, 5), stats: { ST: 1 } }),
      reaction(SkillType.DUMP_OFF)
    );
    expect(await coachAnswer(subject)).toEqual(answer(false));
  });
});

describe("Pile Driver", () => {
  const driver = (more: Partial<PlayerPlacement>) =>
    ({ ...at(0, 10, 5), skills: [SkillType.PILE_DRIVER, SkillType.BLOCK], ...more });
  const scorer: PlayerPlacement = { ...at(0, 11, 5),
    stats: { MA: 8, AG: 2, AV: 7 },
    skills: [SkillType.CATCH, SkillType.DODGE, SkillType.SURE_HANDS],
  };
  const pileDriver = (attacker: PlayerPlacement): Plan => ({
    setup: {
      team1Placements: [attacker, at(1, 13, 4), at(2, 13, 6)],
      team2Placements: [scorer, at(1, 2, 9)],
    },
    script: block,
    face: "pow",
    followUp: true,
  });

  it("fouls their scorer it knocked down when it has nothing left to do", async () => {
    const subject = await reach(
      pileDriver(driver({})),
      reaction(SkillType.PILE_DRIVER)
    );
    expect(await coachAnswer(subject)).toEqual(answer(true));
  });

  it("keeps the ball carrier on his feet", async () => {
    const subject = await reach(
      pileDriver(driver({ hasBall: true })),
      reaction(SkillType.PILE_DRIVER)
    );
    expect(await coachAnswer(subject)).toEqual(answer(false));
  });
});

const hitter = (y: number): PlayerPlacement => ({
  ...at(0, 10, y),
  skills: [SkillType.HIT_AND_RUN],
});

describe("Hit and Run", () => {
  it("steps out of a marker's reach after the block", async () => {
    const subject = await reach(
      {
        setup: {
          team1Placements: [hitter(5), at(1, 2, 1)],
          team2Placements: [at(0, 11, 5), at(1, 9, 6), { ...at(2, 17, 9), hasBall: true }],
        },
        script: block,
        face: "push",
      },
      reaction(SkillType.HIT_AND_RUN)
    );
    expect(await coachAnswer(subject)).toEqual(answer(true));
  });

  it("stays a cage corner of our carrier", async () => {
    const subject = await reach(
      {
        setup: {
          team1Placements: [hitter(4), { ...at(1, 9, 5), hasBall: true }],
          team2Placements: [at(0, 11, 4), at(1, 17, 9)],
        },
        script: block,
        face: "push",
      },
      reaction(SkillType.HIT_AND_RUN)
    );
    expect(await coachAnswer(subject)).toEqual(answer(false));
  });
});

const passWith = (x: number): Plan => ({
  setup: {
    team1Placements: [{ ...at(0, 8, 5), hasBall: true }, at(1, 12, 5)],
    team2Placements: [
      { ...at(0, x, 5), skills: [SkillType.ON_THE_BALL] },
      at(1, 2, 1),
    ],
  },
  script: (subject) => [
    { type: "declare-action", playerId: id(subject, 0), action: "pass" },
    { type: "pass", playerId: id(subject, 0), x: 12, y: 5 },
  ],
});

describe("On the Ball before a pass", () => {
  it("runs in to mark the receiver when no dodge is needed", async () => {
    const subject = await reach(passWith(16), reaction(SkillType.ON_THE_BALL));
    expect(await coachAnswer(subject)).toEqual(answer(true));
  });

  it("stays put when the run takes two dodges beside the receiver", async () => {
    const subject = await reach(passWith(14), reaction(SkillType.ON_THE_BALL));
    expect(await coachAnswer(subject)).toEqual(answer(false));
  });
});

const kickoff = (target: { x: number; y: number }): Plan => ({
  setup: {
    team1Placements: Array.from({ length: 7 }, (_, i) => at(i, 5, i + 2)),
    team2Placements: Array.from({ length: 7 }, (_, i) =>
      i === 3
        ? { ...at(i, 14, i + 2), skills: [SkillType.ON_THE_BALL] }
        : at(i, 14, i + 2)
    ),
    activeTeam: "team2",
    turn: 2,
    phase: GamePhase.KICKOFF,
    subPhase: SubPhase.ROLL_KICKOFF,
  },
  script: (subject) => [
    { type: "kick-ball", playerId: id(subject, 0), ...target },
  ],
});
const landsAt =
  (subject: () => HeadlessGame, test: (d: number) => boolean): Wanted =>
  (pending) => {
    const ball = subject().ctx.gameService.getState().balls[0].at;
    return (
      reaction(SkillType.ON_THE_BALL)(pending) &&
      ball !== null &&
      test(Math.max(Math.abs(ball.x - 14), Math.abs(ball.y - 5)))
    );
  };

async function reachKick(
  target: { x: number; y: number },
  test: (d: number) => boolean
) {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const subject = match(kickoff(target).setup, seed);
    if (await offered(subject, kickoff(target), landsAt(() => subject, test)))
      return subject;
  }
  throw new Error("No seed landed the kick there");
}

describe("On the Ball at the kick-off", () => {
  it("runs toward a ball that lands away from him", async () => {
    const subject = await reachKick({ x: 17, y: 8 }, (d) => d >= 3);
    expect(await coachAnswer(subject)).toEqual(answer(true));
  });

  it("stays on the square the ball lands on", async () => {
    const subject = await reachKick({ x: 16, y: 5 }, (d) => d === 0);
    expect(await coachAnswer(subject)).toEqual(answer(false));
  });
});

const proBlock = (face: BlockResultType): Wanted => (pending) =>
  pending.type === "block-dice" &&
  pending.proAvailable === true &&
  pending.options.length === 1 &&
  pending.options[0]?.type === face;
describe("Pro on block dice", () => {
  const plan: Plan = {
    setup: {
      team1Placements: [{ ...at(0, 10, 5), skills: [SkillType.PRO] }, at(1, 2, 1)],
      team2Placements: [{ ...at(0, 11, 5), hasBall: true }, at(1, 17, 9)],
    },
    script: block,
  };

  it("re-rolls a Push on their carrier", async () => {
    const subject = await reach(plan, proBlock("push"));
    expect(await coachAnswer(subject)).toEqual({
      type: "pro-reroll-block",
      attackerId: id(subject, 0),
      dieIndex: 0,
    });
  });

  it("keeps a Pow", async () => {
    const subject = await reach(plan, proBlock("pow"));
    expect(await coachAnswer(subject)).toEqual({
      type: "choose-block-result",
      index: 0,
    });
  });
});

async function planSteps(subject: HeadlessGame, count: number) {
  const commands: HeadlessCommand[] = [];
  const coach = createPlannerCoach();
  for (let i = 0; i < count; i++) {
    const command = await coachAnswer(subject, coach);
    commands.push(command);
    const response = await subject.execute(command);
    expect(response.ok, JSON.stringify(command)).toBe(true);
  }
  return commands;
}

const OPEN_FIELD = [at(0, 12, 2), at(1, 17, 9)];
const SCREEN = [at(0, 9, 1), at(1, 9, 4), at(2, 9, 7), at(3, 9, 10)];

function union(handOffSpent: boolean, theirs = OPEN_FIELD): HeadlessGame {
  const subject = match(
    {
      team1Roster: RosterName.ELVEN_UNION,
      team1Placements: [
        { ...at(0, 6, 5), hasBall: true, stats: { MA: 6 } },
        { ...at(1, 6, 7), stats: { MA: 8 } },
      ],
      team2Placements: theirs,
    },
    1
  );
  const turn = subject.ctx.gameService.getState().turn;
  if (handOffSpent) turn.spend = { ...turn.spend, handOffs: 1 };
  return subject;
}

function lastTurnScorer(): HeadlessGame {
  const subject = match(
    {
      turn: 6,
      team1Roster: RosterName.ELVEN_UNION,
      team1Placements: [
        { ...at(0, 12, 5), hasBall: true, stats: { MA: 4 } },
        { ...at(1, 12, 7), stats: { MA: 8 } },
      ],
      team2Placements: [at(0, 3, 2), at(1, 3, 9)],
    },
    1
  );
  const turn = subject.ctx.gameService.getState().turn;
  turn.spend = { ...turn.spend, handOffs: 1 };
  return subject;
}

describe("Fumblerooski", () => {
  it("leaves the ball for a faster team-mate who can still score this half", async () => {
    const subject = lastTurnScorer();
    const [declare, drop, end, pickup] = await planSteps(subject, 4);
    expect([declare, drop, end, pickup]).toEqual([
      { type: "declare-action", playerId: id(subject, 0), action: "move" },
      { type: "fumblerooski", playerId: id(subject, 0), x: 12, y: 6 },
      { type: "end-activation", playerId: id(subject, 0) },
      {
        type: "declare-action",
        playerId: fixtureValue(subject.ctx.teams[0].players[1]).id,
        action: "move",
      },
    ]);
  });

  it("keeps the ball when the carrier's run and the team-mate's own move are worth more", async () => {
    const subject = union(true);
    const [declare, step] = await planSteps(subject, 2);
    expect([declare?.type, step?.type]).toEqual(["declare-action", "move"]);
  });

  it("keeps the ball when the team-mate's run after the pick-up meets a screen", async () => {
    const subject = union(true, SCREEN);
    const [declare, step] = await planSteps(subject, 2);
    expect(declare).toEqual({
      type: "declare-action",
      playerId: id(subject, 0),
      action: "move",
    });
    expect(step).toEqual({
      type: "move",
      playerId: id(subject, 0),
      path: [{ x: 7, y: 6 }],
    });
  });

  it("never drops the ball while the Hand-off is unused", async () => {
    const subject = union(false);
    const [, step] = await planSteps(subject, 2);
    expect(step).toEqual({
      type: "move",
      playerId: id(subject, 0),
      path: [{ x: 7, y: 4 }],
    });
  });
});
