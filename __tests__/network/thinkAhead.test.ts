import { describe, expect, it, vi } from "vitest";
import { stateChecksum } from "../../src/headless/checksum";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { HeadlessCommand } from "../../src/headless/protocol";
import { computerOwnsDecision, createComputerCoach } from "../../src/network/computerCoach";
import { createSearchCoach } from "../../src/simulation/ai/search";
import { plannerCoach } from "../../src/simulation/ai/planner";
import type { Coach } from "../../src/simulation/coach";
import { createSimGame, prepareSimInducements } from "../../src/simulation/runMatch";
import { RosterName } from "../../src/types/Team";

const COMMANDS = 110;

interface Played {
  readonly states: string[];
  readonly decidedOnTheBoard: number;
  readonly decidedAhead: number;
}

function countedCoach(board: HeadlessGame, seen: { board: number; ahead: number }): Coach {
  const search = createSearchCoach({ budget: { samples: 1, options: 2, cutAtHandOver: true } });
  return {
    ...search,
    choose(context) {
      seen[context.game === board ? "board" : "ahead"]++;
      return search.choose(context);
    },
  };
}

async function openingTurns(thinksAhead: boolean): Promise<Played> {
  const game = createSimGame(7_100_001, [RosterName.HUMAN, RosterName.ORC], 2, "sevens-lineup");
  await prepareSimInducements(game, false);
  const [us, them] = game.ctx.teams;
  await game.execute({ type: "start-setup", kickingTeamId: them.id });
  const seen = { board: 0, ahead: 0 };
  const states: string[] = [];
  const run = async (command: HeadlessCommand) => {
    const response = await game.execute(command);
    states.push(`${command.type} ${stateChecksum(game)}`);
    for (const coach of coaches) coach.wake();
    return response;
  };
  const coachOf = (teamId: string, coach: Coach) =>
    createComputerCoach({
      game,
      eventBus: game.ctx.eventBus,
      computerTeamId: teamId,
      ...(thinksAhead && { hostTeamId: them.id }),
      mayAct: () => states.length < COMMANDS && computerOwnsDecision(game, teamId, them.id),
      run,
      coach,
      pace: 0,
      seed: 7,
    });
  const coaches = [coachOf(us.id, countedCoach(game, seen)), coachOf(them.id, plannerCoach)];
  for (const coach of coaches) coach.start();
  await vi.waitUntil(() => states.length >= COMMANDS, { timeout: 60_000 });
  for (const coach of coaches) coach.close();
  return { states: states.slice(0, COMMANDS), decidedOnTheBoard: seen.board, decidedAhead: seen.ahead };
}

describe("thinking ahead", () => {
  it("plays the same match, with only a turn's first choices left to make on the board", async () => {
    const plain = await openingTurns(false);
    const ahead = await openingTurns(true);

    expect(ahead.states).toEqual(plain.states);
    expect(ahead.decidedOnTheBoard).toBeLessThan(plain.decidedOnTheBoard / 4);
    expect(ahead.decidedAhead).toBeGreaterThan(plain.decidedOnTheBoard / 2);
  }, 120_000);
});
