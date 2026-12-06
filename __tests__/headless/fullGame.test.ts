import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GameEventNames } from "../../src/types/events";
import { type Scenario } from "../../src/types/Scenario";
import { type GameSnapshot } from "../../src/headless/serialization";
import {
  choosePushDirection,
  kickOff,
  playActivation,
  playSetup,
  takeTouchback,
} from "../utils/botPlay";
import { declareMove, expectTouchdownReset } from "../utils/turnActions";

const SKILL_DECISION_SEED = 1;

async function playFullMatch(seed: number): Promise<{
  finalSnapshot: GameSnapshot;
  commandCount: number;
  sawHalftime: boolean;
  skillDecisions: number;
  resetViolations: string[];
}> {
  const game = new HeadlessGame({ seed, startingPhase: GamePhase.SETUP });

  game.ctx.teams[0].rerolls = 3;
  game.ctx.teams[1].rerolls = 3;
  const gs = game.ctx.gameService;
  let commandCount = 0;
  let sawHalftime = false;
  let kickingTeamId: string | null = null;
  let driveCount = 0;
  let skillDecisions = 0;
  const resetViolations: string[] = [];

  const run = async (command: unknown) => {
    commandCount++;
    return game.execute(command);
  };

  const MAX_COMMANDS = 600;
  while (commandCount < MAX_COMMANDS) {
    const snap = game.snapshot();
    if (snap.phase === GamePhase.GAME_OVER) break;
    if (snap.turn.isHalf2) sawHalftime = true;

    const pending = game.pendingDecision();
    if (pending) {
      if (pending.type === "kickoff-event") {
        await run({ type: "kickoff-skip" });
      } else if (pending.type === "block-dice") {
        await run({ type: "choose-block-result", index: 0 });
      } else if (pending.type === "push-direction") {
        await choosePushDirection(run, pending.options);
      } else if (pending.type === "touchback") {
        await takeTouchback(run, snap, pending.teamId);
      } else if (pending.type === "reroll") {
        skillDecisions++;
        await run({ type: "use-reroll", accept: false });
      } else if (pending.type === "reaction") {
        skillDecisions++;
        await run({ type: "use-reaction", accept: false });
      } else {
        await run({ type: "choose-follow-up", followUp: true });
      }
      continue;
    }

    if (snap.phase === GamePhase.SETUP) {
      if (snap.subPhase === SubPhase.SETUP_KICKING) {
        kickingTeamId = snap.activeTeamId;
        driveCount++;
        if (driveCount > 1) {
          const everyone = snap.teams.flatMap((t) => t.players);
          if (everyone.some((p) => p.position !== null))
            resetViolations.push("a player stayed on the pitch");
          if (snap.ballPosition !== null)
            resetViolations.push("the ball stayed on the pitch");
          const flip = await run({ type: "coin-flip" });
          if (flip.ok) resetViolations.push("a coin flip was accepted");
        }
      }
      await playSetup(game, run, snap);
      continue;
    }

    if (snap.phase === GamePhase.KICKOFF) {
      await kickOff(run, snap, kickingTeamId);
      continue;
    }

    if (snap.phase === GamePhase.PLAY) {
      await playActivation(run, snap);
      continue;
    }

    throw new Error(
      `Bot stuck in phase ${snap.phase}/${String(snap.subPhase)}`
    );
  }

  expect(gs.getState().phase).toBe(GamePhase.GAME_OVER);
  return {
    finalSnapshot: game.snapshot(),
    commandCount,
    sawHalftime,
    skillDecisions,
    resetViolations,
  };
}

const scoresInOrder = (snap: GameSnapshot) =>
  snap.teams.map((t) => snap.score[t.id]);

describe("full headless match", () => {
  it("plays a complete seeded match to GAME_OVER", async () => {
    const { finalSnapshot, commandCount, sawHalftime, resetViolations } =
      await playFullMatch(2025);

    expect(finalSnapshot.phase).toBe(GamePhase.GAME_OVER);
    expect(sawHalftime).toBe(true);
    expect(Object.keys(finalSnapshot.score)).toHaveLength(2);
    expect(commandCount).toBeLessThan(600);
    expect(resetViolations).toEqual([]);

    expect(finalSnapshot.result).toEqual({ reason: "completed" });
  }, 60_000);

  it("the bot answers reroll/reaction decisions when a match raises them", async () => {
    const { finalSnapshot, skillDecisions } =
      await playFullMatch(SKILL_DECISION_SEED);

    expect(finalSnapshot.phase).toBe(GamePhase.GAME_OVER);
    expect(skillDecisions).toBeGreaterThan(0);
  }, 120_000);

  it("is deterministic: same seed twice gives the same final state", async () => {
    const a = await playFullMatch(31_337);
    const b = await playFullMatch(31_337);

    expect(scoresInOrder(a.finalSnapshot)).toEqual(
      scoresInOrder(b.finalSnapshot)
    );
    expect(a.commandCount).toBe(b.commandCount);
  }, 120_000);

  it("scores a touchdown and resets for the next drive", async () => {
    const scenario: Scenario = {
      id: "td-test",
      name: "TD test",
      description: "carrier walks into the end zone",
      setup: {
        team1Placements: [{ playerIndex: 0, x: 17, y: 5 }],
        team2Placements: [{ playerIndex: 0, x: 13, y: 9 }],
        activeTeam: "team1",
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        ballPosition: { x: 17, y: 5 },
      },
    };

    const game = new HeadlessGame({ scenario, seed: 5 });
    const carrier = fixtureValue(game.snapshot().teams[0]).players[0];

    const response = await declareMove(game, fixtureValue(carrier).id, [
      { x: 18, y: 5 },
      { x: 19, y: 5 },
    ]);

    expect(response.ok).toBe(true);
    expect(
      response.events.some((e) => e.name === GameEventNames.Touchdown)
    ).toBe(true);
    expectTouchdownReset(game, response);
  });
});
