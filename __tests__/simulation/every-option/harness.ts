import { isDeepStrictEqual } from "node:util";
import { describe, expect, it } from "vitest";
import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type { HeadlessCommand } from "../../../src/headless/protocol";
import { enumerateDecision } from "../../../src/simulation/candidates";
import type { Coach } from "../../../src/simulation/coach";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import { BUDGETS, createSearchCoach } from "../../../src/simulation/ai/search";
import { createCoachRng } from "../../../src/simulation/rng";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import type { Level, OptionCase, Wants } from "./setup";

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
] as const satisfies readonly { level: Level; coach: () => Coach }[];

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
