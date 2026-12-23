import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { Coach, CoachContext } from "../../src/simulation/coach";
import type { Candidate } from "../../src/simulation/candidates";
import { GamePhase } from "../../src/types/GameState";

type Score = readonly [number, number];

interface ScoredDrive {
  readonly side: 0 | 1;
  readonly before: Score;
}

export function scoreOf(game: HeadlessGame): Score {
  const { score } = game.ctx.gameService.getState();
  return [score[game.ctx.teams[0].id] ?? 0, score[game.ctx.teams[1].id] ?? 0];
}

export function driveResults<T extends ScoredDrive>(
  drives: readonly T[],
  final: Score
): (Omit<T, "before"> & { result: number })[] {
  return drives.map(({ before, ...drive }, index) => {
    const next = drives.slice(index + 1).find((d) => d.side === drive.side);
    const after = next?.before ?? final;
    const other = drive.side === 0 ? 1 : 0;
    const gain = after[drive.side] - before[drive.side];
    return { ...drive, result: gain - (after[other] - before[other]) };
  });
}

export function setupExplorer(
  planner: Coach,
  explore: (context: CoachContext, setups: Candidate[]) => Candidate
): Coach {
  return {
    name: "explorer",
    async choose(context) {
      const { point } = context;
      const setups = point.candidates.filter((c) => c.kind === "setup");
      if (point.phase !== GamePhase.SETUP || setups.length < 2)
        return planner.choose(context);
      const pick = explore(context, setups);
      if (!point.candidates.includes(pick)) point.candidates.push(pick);
      return { index: point.candidates.indexOf(pick) };
    },
  };
}
