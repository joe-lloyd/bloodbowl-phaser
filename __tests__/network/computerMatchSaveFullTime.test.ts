import { describe, expect, it } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { confirmComputerPregame } from "../utils/computerPregame";
import { createCoachRng } from "../../src/simulation/rng";
import { whenEngineQuiet } from "../../src/game/core/GameFlowManager";
import { GamePhase } from "../../src/types/GameState";
import {
  ms,
  latest,
  liveGame,
  startNew,
  resume,
  humanStep,
  forgetMatch,
} from "../utils/computerMatchSession";

interface SaveRun {
  live: ReturnType<typeof startNew>;
  reloads: number;
  sinceReload: number;
  resumedFrom: string;
}

const isFullTime = () => liveGame().snapshot().phase === GamePhase.GAME_OVER;

async function advance(
  run: SaveRun,
  rng: ReturnType<typeof createCoachRng>
): Promise<SaveRun> {
  const sinceReload = run.sinceReload + (await humanStep(run.live, rng));
  if (sinceReload < 25 || isFullTime()) return { ...run, sinceReload };

  await whenEngineQuiet();
  await ms(100);
  const save = fixtureValue(latest);
  const saved = JSON.stringify(save.snapshot);
  const stale = saved === run.resumedFrom;
  expect(stale ? sinceReload : 0).toBeLessThan(150);
  if (stale) return { ...run, sinceReload };

  run.live.close();
  const next = resume(save);
  next.boardReady();
  return {
    live: next.live,
    reloads: run.reloads + 1,
    sinceReload: 0,
    resumedFrom: saved,
  };
}

describe("saving a match against the computer", () => {
  it("plays to full time across reloads, then clears the save", async () => {
    let run: SaveRun = {
      live: startNew(0),
      reloads: 0,
      sinceReload: 0,
      resumedFrom: "",
    };
    await confirmComputerPregame(run.live);
    await run.live.run({ type: "start-setup", kickingTeamId: "team2" });
    const rng = createCoachRng(5);
    while (!isFullTime()) run = await advance(run, rng);

    const final = liveGame().snapshot();
    expect(final.phase).toBe(GamePhase.GAME_OVER);
    expect(final.turn.isHalf2).toBe(true);
    expect(run.reloads).toBeGreaterThan(3);

    await whenEngineQuiet();
    await ms(150);
    run.live.close();
    forgetMatch();
    expect(latest).toBeNull();
  }, 280_000);
});
