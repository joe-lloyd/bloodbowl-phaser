import { isDeepStrictEqual } from "node:util";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type {
  HeadlessCommand,
  PendingDecision,
} from "../../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../../src/types/GameState";
import type {
  PlayerPlacement,
  ScenarioSetup,
} from "../../../src/types/Scenario";
import type { BlockResultType } from "../../../src/services/BlockResolutionService";
import type { SkillType } from "../../../src/types/Skills";
import { enumerateDecision } from "../../../src/simulation/candidates";
import type { Coach } from "../../../src/simulation/coach";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import { BUDGETS, createSearchCoach } from "../../../src/simulation/ai/search";
import { createCoachRng } from "../../../src/simulation/rng";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import type { MatchFormat } from "../../../src/game/variants/activeMatch";

const GAPS =
  "https://github.com/joe-lloyd/bloodbowl-phaser/issues/281#issuecomment-7454334711";

const LAB_HARD_SAMPLES = 4;

const LEVELS = [
  { level: "planner", coach: (): Coach => createPlannerCoach() },
  {
    level: "Hard",
    coach: (): Coach =>
      createSearchCoach({
        budget: {
          samples: LAB_HARD_SAMPLES,
          options: BUDGETS.hard.options,
          cutAtHandOver: true,
        },
      }),
  },
] as const;

type Level = (typeof LEVELS)[number]["level"];

type Setup = Pick<ScenarioSetup, "team1Placements"> & Partial<ScenarioSetup>;

export function board(
  setup: Setup,
  seed = 1,
  format?: MatchFormat
): HeadlessGame {
  const subject = new HeadlessGame({
    seed,
    ...(format && { format }),
    scenario: {
      id: "every-option",
      name: "Every option",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 3,
        teamRerolls: { team1: 0, team2: 0 },
        team2Placements: [{ playerIndex: 0, x: 1, y: 1 }],
        ...setup,
      },
    },
  });
  subject.keepForks();
  return subject;
}

export const at = (
  playerIndex: number,
  [x, y]: readonly [number, number],
  extra: Partial<PlayerPlacement> = {}
): PlayerPlacement => ({ playerIndex, x, y, ...extra });

export const ourId = (subject: HeadlessGame, index: number) =>
  fixtureValue(subject.ctx.teams[0].players[index]).id;

export const theirId = (subject: HeadlessGame, index: number) =>
  fixtureValue(subject.ctx.teams[1].players[index]).id;

type Wants = Readonly<Record<string, unknown>>;

const matches = (wants: Wants) => (command: HeadlessCommand) => {
  const fields = new Map(Object.entries(command));
  return Object.entries(wants).every(([name, value]) =>
    isDeepStrictEqual(fields.get(name), value)
  );
};

export async function chooseAndExecute(
  subject: HeadlessGame,
  coach: Coach,
  point: Awaited<ReturnType<typeof enumerateDecision>>
) {
  const choice = await coach.choose({
    game: subject,
    snapshot: subject.snapshot(),
    point,
    rng: createCoachRng(1),
  });
  const command = fixtureValue(point.candidates[choice.index]).commands[0];
  return { command, response: await subject.execute(command) };
}

type Stop = (command: HeadlessCommand) => boolean;

async function play(subject: HeadlessGame, coach: Coach, stop: Stop) {
  const team = subject.ctx.teams[0].id;
  const commands: HeadlessCommand[] = [];
  for (let i = 0; i < 40; i++) {
    const point = await enumerateDecision(subject, null);
    if (point.teamId !== team || point.candidates.length === 0) break;
    const { command, response } = await chooseAndExecute(subject, coach, point);
    expect({ ok: response.ok, command: JSON.stringify(command) }).toMatchObject(
      { ok: true }
    );
    commands.push(command);
    if (stop(command) || command.type === "end-turn") break;
  }
  return commands;
}

export interface OptionCase {
  name: string;
  board: () => HeadlessGame | Promise<HeadlessGame>;
  wants: (subject: HeadlessGame) => Wants;
  gap?: Partial<Record<Level, string>>;
  plannerOnly?: string;
  refuses?: true;
  ends?: (subject: HeadlessGame) => boolean;
}

const MINUTE = 60_000;

function testFor(gap: string | undefined, skip: string | undefined) {
  if (skip !== undefined) return it.skip;
  return gap === undefined ? it : it.fails;
}

function nameFor(
  name: string,
  gap: string | undefined,
  skip: string | undefined
) {
  if (skip !== undefined) return `${name} (skipped: ${skip})`;
  return gap === undefined ? name : `${name} (gap: ${gap}, ${GAPS})`;
}

function expectChoice(
  commands: HeadlessCommand[],
  wants: Wants,
  refuses: true | undefined
) {
  if (refuses) {
    expect(commands).not.toContainEqual(expect.objectContaining(wants));
    return;
  }
  expect(commands).toContainEqual(expect.objectContaining(wants));
}

export function optionSuite(title: string, cases: readonly OptionCase[]) {
  describe.each(LEVELS)(`${title} at $level`, ({ level, coach }) => {
    for (const option of cases) {
      const gap = option.gap?.[level];
      const skip = level === "Hard" ? option.plannerOnly : undefined;
      const test = testFor(gap, skip);
      const name = nameFor(option.name, gap, skip);
      test(
        name,
        async () => {
          const subject = await option.board();
          const wants = option.wants(subject);
          const { ends } = option;
          const stop: Stop = (command) =>
            matches(wants)(command) || (ends?.(subject) ?? false);
          const commands = await play(subject, coach(), stop);
          if (ends) expect(ends(subject)).toBe(!option.refuses);
          else expectChoice(commands, wants, option.refuses);
        },
        2 * MINUTE
      );
    }
  });
}

export interface Plan {
  setup: Setup;
  script: (subject: HeadlessGame) => HeadlessCommand[];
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

function scripted(
  pending: PendingDecision,
  plan: Plan
): HeadlessCommand | null {
  if (pending.type === "block-dice") return blockDice(pending, plan.face);
  if (pending.type === "follow-up")
    return { type: "choose-follow-up", followUp: plan.followUp ?? false };
  if (pending.type === "reroll") return { type: "use-reroll", accept: false };
  if (pending.type !== "push-direction") return null;
  const [square] = pending.options;
  return square ? { type: "choose-push-direction", ...square } : null;
}

type Wanted = (pending: PendingDecision) => boolean;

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

const SEEDS = 400;

export async function reach(plan: Plan, wanted: Wanted): Promise<HeadlessGame> {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const subject = board(plan.setup, seed);
    if (await offered(subject, plan, wanted)) return subject;
  }
  throw new Error("No seed reached the offer");
}

export const declared = (
  playerId: string,
  action: string,
  more: Wants = {}
): Wants => ({ type: "declare-action", playerId, action, ...more });

export const reaction =
  (skill: SkillType) =>
  (pending: PendingDecision): boolean =>
    pending.type === "reaction" && pending.skill === skill;

const accepts = { type: "use-reaction", accept: true };

export const declines = { type: "use-reaction", accept: false };

const theirMove =
  (to: { x: number; y: number }) =>
  (subject: HeadlessGame): HeadlessCommand[] => [
    { type: "declare-action", playerId: theirId(subject, 0), action: "move" },
    { type: "move", playerId: theirId(subject, 0), path: [to] },
  ];

export const blockBy =
  (team: 0 | 1) =>
  (subject: HeadlessGame): HeadlessCommand[] => {
    const [attacker, defender] =
      team === 0
        ? [ourId(subject, 0), theirId(subject, 0)]
        : [theirId(subject, 0), ourId(subject, 0)];
    return [
      { type: "declare-action", playerId: attacker, action: "block" },
      { type: "block", attackerId: attacker, defenderId: defender },
    ];
  };

export const reacts = (
  name: string,
  plan: Plan,
  skill: SkillType
): OptionCase => ({
  name,
  board: () => reach(plan, reaction(skill)),
  wants: () => accepts,
});

export const ourBlock = (
  skills: NonNullable<PlayerPlacement["skills"]>
): Plan => ({
  setup: {
    team1Placements: [at(0, [10, 5], { skills }), at(1, [2, 1])],
    team2Placements: [at(0, [11, 5], { hasBall: true }), at(1, [17, 9])],
  },
  script: blockBy(0),
});

export const dodgesAway = (ours: Partial<PlayerPlacement>): Plan => ({
  setup: {
    activeTeam: "team2",
    team1Placements: [at(0, [11, 5], ours), at(1, [2, 1])],
    team2Placements: [at(0, [10, 5], { hasBall: true }), at(1, [15, 9])],
  },
  script: theirMove({ x: 9, y: 5 }),
});

export const carrierDodges = (
  teamRerolls: NonNullable<ScenarioSetup["teamRerolls"]>,
  mates: PlayerPlacement[]
): Plan => ({
  setup: {
    teamRerolls,
    team1Placements: [
      at(0, [14, 5], { hasBall: true, stats: { MA: 6, AG: 4 } }),
      ...mates,
    ],
    team2Placements: [at(0, [13, 5])],
  },
  script: (subject) => [
    { type: "declare-action", playerId: ourId(subject, 0), action: "move" },
    { type: "move", playerId: ourId(subject, 0), path: [{ x: 15, y: 5 }] },
  ],
});
