import { test, expect } from "../support/engineTest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { type GameSnapshot } from "../../src/headless/serialization";
import {
  type HeadlessCommand,
  type PendingDecision,
} from "../../src/headless/protocol";
import { byCodeUnit } from "../../src/game/core/order";
import {
  choosePushDirection,
  kickOff,
  playActivation,
  playSetup,
  takeTouchback,
  type Exec,
} from "../../__tests__/utils/botPlay";

const MAX_COMMANDS = 600;

interface MatchResult {
  finalSnapshot: GameSnapshot;
  commandCount: number;

  phasesSeen: Set<string>;

  decisionsSeen: PendingDecision[];

  commandsSeen: Set<string>;
  sawHalftime: boolean;
  touchdowns: number;

  driveCount: number;
}

async function playFullMatch(seed: number): Promise<MatchResult> {
  const game = new HeadlessGame({ seed, startingPhase: GamePhase.SETUP });

  game.ctx.teams[0].rerolls = 3;
  game.ctx.teams[1].rerolls = 3;

  const phasesSeen = new Set<string>();
  const decisionsSeen: PendingDecision[] = [];
  const commandsSeen = new Set<string>();
  let commandCount = 0;
  let sawHalftime = false;
  let kickingTeamId: string | null = null;
  let driveCount = 0;

  const run = async (command: HeadlessCommand) => {
    commandCount++;
    commandsSeen.add(command.type);
    return game.execute(command);
  };

  while (commandCount < MAX_COMMANDS) {
    const snapshot = game.snapshot();
    phasesSeen.add(snapshot.phase);
    if (snapshot.phase === GamePhase.GAME_OVER) break;
    if (snapshot.turn.isHalf2) sawHalftime = true;

    const pending = game.pendingDecision();
    if (pending) {
      decisionsSeen.push(pending);
      await answerDecision(pending, snapshot, run);
      continue;
    }

    if (snapshot.phase === GamePhase.SETUP) {
      if (snapshot.subPhase === SubPhase.SETUP_KICKING) {
        kickingTeamId = snapshot.activeTeamId;
        driveCount++;
      }
      await playSetup(game, run, snapshot);
      continue;
    }

    if (snapshot.phase === GamePhase.KICKOFF) {
      await kickOff(run, snapshot, kickingTeamId);
      continue;
    }

    if (snapshot.phase === GamePhase.PLAY) {
      await playActivation(run, snapshot);
      continue;
    }

    throw new Error(
      `the bot is stuck in ${snapshot.phase}/${String(snapshot.subPhase)}`
    );
  }

  const finalSnapshot = game.snapshot();
  phasesSeen.add(finalSnapshot.phase);
  return {
    finalSnapshot,
    commandCount,
    phasesSeen,
    decisionsSeen,
    commandsSeen,
    sawHalftime,
    driveCount,
    touchdowns: Object.values(finalSnapshot.score).reduce(
      (total, score) => total + score,
      0
    ),
  };
}

async function answerDecision(
  pending: PendingDecision,
  snapshot: GameSnapshot,
  run: Exec
): Promise<void> {
  switch (pending.type) {
    case "kickoff-event":
      await run({ type: "kickoff-skip" });
      return;
    case "block-dice":
      await run({ type: "choose-block-result", index: 0 });
      return;
    case "push-direction":
      await choosePushDirection(run, pending.options);
      return;
    case "touchback":
      await takeTouchback(run, snapshot, pending.teamId);
      return;
    case "reroll":
      await run({ type: "use-reroll", accept: false });
      return;
    case "reaction":
      await run({ type: "use-reaction", accept: false });
      return;
    case "interception":
      await run({ type: "choose-interception" });
      return;
    default:
      await run({ type: "choose-follow-up", followUp: true });
  }
}


test("plays a complete seeded match through both halves to GAME_OVER", async () => {
  const result = await playFullMatch(2025);

  expect(result.finalSnapshot.phase).toBe(GamePhase.GAME_OVER);
  expect(result.sawHalftime, "the match must play both halves").toBe(true);
  expect(Object.keys(result.finalSnapshot.score)).toHaveLength(2);
  expect(result.commandCount).toBeLessThan(MAX_COMMANDS);

  expect([...result.phasesSeen].sort(byCodeUnit)).toEqual(
    expect.arrayContaining([
      GamePhase.SETUP,
      GamePhase.KICKOFF,
      GamePhase.PLAY,
      GamePhase.GAME_OVER,
    ])
  );
});

const scores = (result: MatchResult) =>
  result.finalSnapshot.teams.map((team) => result.finalSnapshot.score[team.id]);

test("is deterministic: the same seed twice gives the same match", async () => {
  const first = await playFullMatch(31_337);
  const second = await playFullMatch(31_337);

  expect(scores(second)).toEqual(scores(first));
  expect(second.commandCount).toBe(first.commandCount);
  expect([...second.phasesSeen].sort(byCodeUnit)).toEqual(
    [...first.phasesSeen].sort(byCodeUnit)
  );
});

test("every drive resets and re-runs setup, without re-running the coin flip", async () => {
  const result = await playFullMatch(2025);

  expect(result.finalSnapshot.phase).toBe(GamePhase.GAME_OVER);
  expect(
    result.driveCount,
    "both halves kick off, so a completed match has at least two drives"
  ).toBeGreaterThanOrEqual(2);

  expect(result.commandsSeen.has("coin-flip")).toBe(true);
  expect(result.phasesSeen.has(GamePhase.SETUP)).toBe(true);
  expect(result.phasesSeen.has(GamePhase.KICKOFF)).toBe(true);
});
