import { z } from "zod";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { createSimGame, runMatch } from "../../src/simulation/runMatch";
import { heuristicCoach } from "../../src/simulation/coaches/heuristic";
import { GameEventNames } from "../../src/types/events";
import { GamePhase } from "../../src/types/GameState";
import { RosterName } from "../../src/types/Team";
import type { KickoffEvent } from "../../src/game/kickoff/kickoffEvents";
import { GameConfig } from "../../src/config/GameConfig";

const ROSTERS: [RosterName, RosterName] = [RosterName.HUMAN, RosterName.ORC];

async function play(seed: number, knockout: boolean) {
  const game = createSimGame(seed, ROSTERS, 3, "sevens-lineup");
  const state = () => game.ctx.gameService.getState();
  if (knockout) state().knockout = true;
  const { eventBus } = game.ctx;
  const [home, away] = [game.ctx.teams[0].id, game.ctx.teams[1].id];

  let rerollsAtFullTime: Record<string, number> | undefined;
  let rerollsInExtraTime: Record<string, number> | undefined;
  eventBus.on(GameEventNames.TurnEnded, () => {
    if (!state().turn.extraTime)
      rerollsAtFullTime = { ...state().teamRerollsUsed };
  });
  eventBus.on(GameEventNames.PhaseChanged, ({ phase }) => {
    if (phase === GamePhase.HALFTIME && state().turn.extraTime)
      rerollsInExtraTime = { ...state().teamRerollsUsed };
  });

  const extraTimeTurns: Record<string, [number, number]> = {};
  let extraTimeOpeningKickoff: KickoffEvent | undefined;
  eventBus.on(GameEventNames.KickoffResult, ({ event }) => {
    if (state().turn.extraTime && Object.keys(extraTimeTurns).length === 0)
      extraTimeOpeningKickoff = event;
  });
  eventBus.on(GameEventNames.TurnStarted, ({ teamId, turnNumber }) => {
    if (!state().turn.extraTime) return;
    extraTimeTurns[teamId] = [
      extraTimeTurns[teamId]?.[0] ?? turnNumber,
      turnNumber,
    ];
  });
  let fullTime = "";
  eventBus.on(GameEventNames.UI_GameLog, (line) => {
    if (line.startsWith("FULL TIME")) fullTime = line;
  });
  const rollOff: Record<string, number>[] = [];

  let extraTimeKickoff: number | undefined;
  eventBus.on(GameEventNames.DiceRoll, (roll) => {
    if (state().turn.extraTime && roll.rollType === "Kickoff Event")
      extraTimeKickoff ??= roll.total;
  });
  eventBus.on(GameEventNames.DiceRoll, (roll) => {
    if (!roll.rollType.startsWith("Extra Time roll-off")) return;
    if (roll.teamId === home)
      rollOff.push({ [home]: z.number().parse(roll.value) });
    else
      fixtureValue(rollOff.at(-1))[away] = z
        .number()
        .parse(roll.value);
  });

  const recording = await runMatch({
    seed,
    rosters: ROSTERS,
    coaches: [heuristicCoach, heuristicCoach],
    game,
  });
  const last = rollOff.at(-1);
  return {
    recording,
    state: state(),
    home,
    away,
    rerollsAtFullTime,
    rerollsInExtraTime,
    extraTimeTurns,
    extraTimeOpeningKickoff,
    fullTime,
    rollOffWinner:
      last && (fixtureValue(last[home]) > fixtureValue(last[away]) ? 0 : 1),
    kickChoice: recording.steps.find((step) => step.label === "Use Extra Time"),
  };
}

const PENALTIES_SEED = 1;
const EXTRA_TIME_WIN_SEED = 2;
const FULL_TIME_WIN_SEED = 3;

describe("a knockout tie", () => {
  it("goes to Penalties when still level after Extra Time", async () => {
    const game = await play(PENALTIES_SEED, true);
    const { state, home, away } = game;

    expect(game.recording.findings).toEqual([]);
    expect(state.phase).toBe(GamePhase.GAME_OVER);
    expect(game.kickChoice?.team).toBe(game.rollOffWinner);
    expect(game.rerollsInExtraTime).toEqual(game.rerollsAtFullTime);
    expect(state.result).toEqual({
      reason: "completed",
      penalties: { [home]: 3, [away]: 2 },
    });
    expect(game.extraTimeTurns).toEqual({
      [home]: [2, GameConfig.TURNS_PER_HALF],
      [away]: [2, GameConfig.TURNS_PER_HALF],
    });
    expect(game.fullTime).toBe(
      "FULL TIME — Home 0 : 0 Away (Home win on Penalties, 3–2)"
    );
  }, 60_000);

  it("ends Extra Time without Penalties when one side leads", async () => {
    const game = await play(EXTRA_TIME_WIN_SEED, true);
    const { state, home, away } = game;

    expect(game.recording.findings).toEqual([]);
    expect(state.phase).toBe(GamePhase.GAME_OVER);
    expect(state.score).toEqual({ [home]: 0, [away]: 1 });
    expect(game.kickChoice?.team).toBe(game.rollOffWinner);
    expect(game.rerollsInExtraTime).toEqual(game.rerollsAtFullTime);
    expect(state.result).toEqual({ reason: "completed" });
  }, 60_000);

  it("skips Extra Time when the score is not level at full time", async () => {
    const game = await play(FULL_TIME_WIN_SEED, true);
    const { state, home, away } = game;

    expect(game.recording.findings).toEqual([]);
    expect(state.phase).toBe(GamePhase.GAME_OVER);
    expect(state.score).toEqual({ [home]: 0, [away]: 1 });
    expect(game.rerollsInExtraTime).toBeUndefined();
    expect(state.result).toEqual({ reason: "completed" });
  }, 60_000);

  it("ends a game level after the second half as a draw when it is not a knockout", async () => {
    const friendly = await play(PENALTIES_SEED, false);
    const { home, away } = friendly;

    expect(friendly.state.score).toEqual({ [home]: 0, [away]: 0 });
    expect(friendly.rerollsInExtraTime).toBeUndefined();
    expect(friendly.fullTime).toBe("FULL TIME — Home 0 : 0 Away (draw)");
    expect(friendly.state.result).toEqual({ reason: "completed" });
  }, 60_000);
});
