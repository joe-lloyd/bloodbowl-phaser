import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { type MatchSave } from "../../../src/headless/serialization";
import { type Activation } from "../../../src/simulation/ai/activations";
import { readBoard } from "../../../src/simulation/ai/board";
import { evaluate } from "../../../src/simulation/ai/evaluate";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import { sampleSeed, scorePlayout } from "../../../src/simulation/ai/search";
import { type Candidate, enumerateDecision } from "../../../src/simulation/candidates";
import { type Coach } from "../../../src/simulation/coach";
import { type CoachRng, createCoachRng } from "../../../src/simulation/rng";
import { GamePhase } from "../../../src/types/GameState";

export type Step = (candidate: Candidate) => boolean;

const PLAYOUT_COMMANDS = 200;

export interface Root {
  save: MatchSave;
  us: string;
}

interface Playout {
  game: HeadlessGame;
  us: string;
  rng: CoachRng;
  startScore: Record<string, number>;
  handedOver: boolean;
  forced: number;
}

function finished(playout: Playout): boolean {
  const state = playout.game.ctx.gameService.getState();
  if (state.activeTeamId !== playout.us) playout.handedOver = true;
  const scored = Object.keys(playout.startScore).some(
    (team) => (state.score[team] ?? 0) !== playout.startScore[team]
  );
  return (
    scored ||
    state.phase !== GamePhase.PLAY ||
    (playout.handedOver && state.activeTeamId === playout.us && !playout.game.pendingDecision())
  );
}

interface Streams {
  dice: number;
  coach: number;
}

function seeded(root: Root, { dice, coach }: Streams): Playout {
  const game = new HeadlessGame({ matchSave: root.save, lazySnapshots: true });
  const state = game.ctx.rng.captureState();
  game.ctx.rng.restoreState({ ...state, currentSeed: dice });
  return {
    game,
    us: root.us,
    rng: createCoachRng(coach),
    startScore: { ...game.ctx.gameService.getState().score },
    handedOver: false,
    forced: 0,
  };
}

async function pick(policy: Coach, playout: Playout, queue: Step[]): Promise<Candidate | undefined> {
  const { game } = playout;
  const point = await enumerateDecision(game, null);
  const next = queue[0];
  const forced = next && !point.pending ? point.candidates.findIndex((candidate) => next(candidate)) : -1;
  if (forced >= 0) {
    queue.shift();
    playout.forced++;
    return point.candidates[forced];
  }
  if (!point.pending) queue.length = 0;
  if (point.candidates.length === 0) return undefined;
  const snapshot = game.snapshot();
  const { index } = await policy.choose({ game, snapshot, point, rng: playout.rng });
  return point.candidates[index];
}

async function refused(game: HeadlessGame, candidate: Candidate): Promise<boolean> {
  for (const command of candidate.commands) {
    const response = await game.execute(command);
    if (!response.ok) return true;
  }
  return false;
}

interface Forced {
  value: number;
  ran: number;
}

async function forcedPlayout(root: Root, steps: readonly Step[], streams: Streams): Promise<Forced> {
  const playout = seeded(root, streams);
  const policy = createPlannerCoach();
  const queue = [...steps];
  for (let n = 0; n < PLAYOUT_COMMANDS && !finished(playout); n++) {
    const candidate = await pick(policy, playout, queue);
    if (!candidate) break;
    if (await refused(playout.game, candidate)) break;
  }
  return { value: evaluate(readBoard(playout.game, root.us)), ran: playout.forced / Math.max(1, steps.length) };
}

export interface Baseline {
  index: number;
  plan: Activation | undefined;
}

export interface Comparison {
  diff: number;
  se: number;
  ran: number;
}

export interface CompareArgs {
  root: Root;
  baseline: Baseline;
  options: readonly (readonly Step[])[];
  samples: number;
  seed: number;
}

interface Sample {
  diff: number;
  ran: number;
}

function summary(samples: readonly Sample[]): Comparison {
  const n = Math.max(1, samples.length);
  const mean = samples.reduce((sum, s) => sum + s.diff, 0) / n;
  const variance = samples.reduce((sum, s) => sum + (s.diff - mean) ** 2, 0) / Math.max(1, n - 1);
  const ran = samples.reduce((sum, s) => sum + s.ran, 0) / n;
  return { diff: mean, se: Math.sqrt(variance / n), ran };
}

export async function compare({ root, baseline, options, samples, seed }: CompareArgs): Promise<Comparison[]> {
  const diffs = options.map((): Sample[] => []);
  for (let sample = 0; sample < samples; sample++) {
    const dice = sampleSeed(seed, sample);
    const { plain: base } = await scorePlayout({
      root: { save: root.save, since: [] },
      us: root.us,
      index: baseline.index,
      seed: dice,
      openingPlan: baseline.plan,
    });
    const streams = { dice, coach: sampleSeed(dice, baseline.index) };
    for (const [i, steps] of options.entries()) {
      const forced = await forcedPlayout(root, steps, streams);
      diffs[i]?.push({ diff: forced.value - base, ran: forced.ran });
    }
  }
  return diffs.map((list) => summary(list));
}
