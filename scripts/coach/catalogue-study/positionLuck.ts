import { type GameFork, HeadlessGame } from "../../../src/headless/HeadlessGame";
import { readBoard } from "../../../src/simulation/ai/board";
import { evaluate } from "../../../src/simulation/ai/evaluate";
import { createCoachRng } from "../../../src/simulation/rng";
import { snapshotHash } from "../../../src/simulation/runMatch";
import { createLuckLedger } from "../../../src/simulation/ai/rollLuck";
import { openTrace } from "./replay";

interface DiceCall {
  count: number;
  sides: number;
}

interface Booking {
  fork: GameFork;
  command: unknown;
  call: DiceCall;
}

type Values = [number, number];

function recordDice(game: HeadlessGame, script: number[][]): DiceCall[] {
  const rng = game.ctx.rng;
  const roll = rng.rollMultipleDice.bind(rng);
  const calls: DiceCall[] = [];
  rng.rollMultipleDice = (count, sides) => {
    calls.push({ count, sides });
    return script.shift() ?? roll(count, sides);
  };
  return calls;
}

const teamIds = (game: HeadlessGame) => [game.ctx.teams[0].id, game.ctx.teams[1].id] as const;

function values(game: HeadlessGame): Values {
  const [home, away] = teamIds(game);
  return [evaluate(readBoard(game, home)), evaluate(readBoard(game, away))];
}

function outcomes({ count, sides }: DiceCall, samples: number, seed: number): number[][] {
  const combos = sides ** count;
  const rng = createCoachRng(seed);
  const digits = (index: number) =>
    Array.from({ length: count }, (_, die) => 1 + (Math.floor(index / sides ** die) % sides));
  return combos <= samples
    ? Array.from({ length: combos }, (_, index) => digits(index))
    : Array.from({ length: samples }, () => digits(rng.int(combos)));
}

async function forcedValues(booking: Booking, outcome: number[], seed: number): Promise<Values> {
  const copy = new HeadlessGame({ matchSave: booking.fork.save, lazySnapshots: true });
  for (const command of booking.fork.since) await copy.execute(command);
  copy.ctx.rng.restoreState({ ...copy.ctx.rng.captureState(), currentSeed: seed });
  recordDice(copy, [outcome]);
  await copy.execute(booking.command);
  return values(copy);
}

function createPositionLedger(game: HeadlessGame, samples: number) {
  const actual: Values = [0, 0];
  const expected: Values = [0, 0];
  let rolls = 0;
  game.keepForks();
  const calls = recordDice(game, []);

  const book = async (booking: Booking, step: number) => {
    const forced = outcomes(booking.call, samples, step);
    const seeds = createCoachRng(~step);
    let sums: Values = [0, 0];
    for (const outcome of forced) {
      const [home, away] = await forcedValues(booking, outcome, seeds.int(2_147_483_647));
      sums = [sums[0] + home, sums[1] + away];
    }
    const [home, away] = values(game);
    actual[0] += home;
    actual[1] += away;
    expected[0] += sums[0] / forced.length;
    expected[1] += sums[1] / forced.length;
    rolls++;
  };

  return {
    execute: async (command: unknown, step: number) => {
      const fork = game.fork();
      calls.length = 0;
      const response = await game.execute(command);
      const [call] = calls;
      if (call && fork) await book({ fork, command, call }, step);
      return response;
    },
    snapshot: () =>
      ([0, 1] as const).map((side) => ({
        side,
        roll: "Position",
        rolls,
        chance: expected[side],
        successes: actual[side],
      })),
  };
}

export async function replayLedgers(file: string, samples: number) {
  const { recording, game } = openTrace(file);
  const exact = createLuckLedger(game);
  const position = samples > 0 ? createPositionLedger(game, samples) : null;
  for (const [index, step] of recording.steps.entries()) {
    const response = position ? await position.execute(step.command, index) : await game.execute(step.command);
    if (response.ok !== step.ok) throw new Error(`${file} diverged at step ${String(index)}`);
  }
  const hash = snapshotHash(game.snapshot());
  if (hash !== recording.final.hash) throw new Error(`${file} replayed to ${hash}, not ${recording.final.hash}`);
  return { hash, luck: exact.snapshot(), ...(position && { position: position.snapshot() }) };
}
