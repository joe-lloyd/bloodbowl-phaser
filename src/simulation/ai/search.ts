import { stateChecksum } from "../../headless/checksum";
import { type GameFork, HeadlessGame } from "../../headless/HeadlessGame";
import { GamePhase, type GameState } from "../../types/GameState";
import { type Candidate, enumerateDecision } from "../candidates";
import { type Coach, type CoachChoice, type CoachContext } from "../coach";
import { type CoachRng, createCoachRng } from "../rng";
import {
  type Activation,
  activations,
  planIdentity,
  plainActivation,
} from "./activations";
import { type Board, readBoard } from "./board";
import {
  type EvaluationWeights,
  type Receiver,
  driveOverScore,
  evaluate,
  handOverScore,
} from "./evaluate";
import {
  type CreatePlannerCoachArgs,
  type PlannerCoach,
  type RetainedPlan,
  availableActions,
  createPlannerCoach,
  declarationIndex,
  noteFor,
  plannerWeights,
  travels,
} from "./planner";
import {
  type KnownStep,
  type Link,
  type PlayoutMemo,
  createTurnMemo,
  positionKey,
} from "./playoutMemo";
import { type RazzleOption, bestRazzle } from "./razzleChoices";
import type { HeadlessCommand } from "../../headless/protocol";
import type { Weights } from "./weights";

export interface SearchBudget {
  samples: number;

  options: number;

  deadlineMs?: number;

  cutAtHandOver?: boolean;

  ahead?: "blend" | "next";

  deepen?: number;

  deathbowl?: Pick<SearchBudget, "samples" | "options">;
}

export const BUDGETS = {
  hard: {
    samples: 8,
    options: 10,
    deadlineMs: 1500,
    cutAtHandOver: true,
    deathbowl: { samples: 10, options: 8 },
  },
  legend: {
    samples: 8,
    options: 10,
    deadlineMs: 4000,
    cutAtHandOver: true,
    ahead: "blend",
    deathbowl: { samples: 24, options: 8 },
  },
} as const satisfies Record<string, SearchBudget>;

export const withoutDeadline = (budget: SearchBudget): SearchBudget => ({
  samples: budget.samples,
  options: budget.options,
  ...(budget.cutAtHandOver && { cutAtHandOver: true }),
  ...(budget.ahead && { ahead: budget.ahead }),
  ...(budget.deepen && { deepen: budget.deepen }),
  ...(budget.deathbowl && { deathbowl: budget.deathbowl }),
});

const budgetFor = (budget: SearchBudget, game: HeadlessGame): SearchBudget =>
  game.ctx.gameService.getState().gameType === "deathbowl"
    ? { ...budget, ...budget.deathbowl }
    : budget;

export interface Option {
  index: number;
  activation: Activation;
}

const PLAYOUT_COMMANDS = 200;

export const pastDeadline = (deadlineAt: number | undefined) =>
  deadlineAt !== undefined && Date.now() > deadlineAt;

export function shortlist(
  { game, point }: Pick<CoachContext, "game" | "point">,
  w: Weights,
  size: number
): Option[] {
  const board = readBoard(game, point.teamId);
  const out: Option[] = [];
  const seen = new Set<string>();
  const found = activations({
    board: board,
    w: w,
    available: availableActions(point.candidates),
  });
  for (const activation of found) {
    const id = planIdentity(activation);
    if (seen.has(id)) continue;
    seen.add(id);
    const index = declarationIndex(point.candidates, activation);
    if (index >= 0) out.push({ index, activation });
    if (out.length >= size) break;
  }
  return out;
}

async function replay(root: GameFork): Promise<HeadlessGame> {
  const game = new HeadlessGame({
    matchSave: root.save,
    lazySnapshots: true,
    neverYields: true,
  });
  for (const command of root.since) await game.execute(command);
  return game;
}

type Tuning = Pick<
  CreatePlannerCoachArgs,
  "weights" | "rosters" | "gameTypes"
>;

interface ScorePlayoutArgs {
  root: GameFork;
  us: string;
  index: number;
  opening?: HeadlessCommand | undefined;
  seed: number;
  tuning?: Tuning | undefined;
  openingPlan?: Activation | undefined;
  evaluation?: EvaluationWeights | undefined;
  memo?: PlayoutMemo | undefined;
  opened?: Link | undefined;
  deadlineAt?: number | undefined;
  cut?: Cut | undefined;
}

export type HandOverValue = (board: Board) => number | null;

type DriveOverValue = (
  board: Board,
  receiver: Receiver
) => number | null;

interface Cut {
  handOver: HandOverValue;
  driveOver?: DriveOverValue;
  ahead?: SearchBudget["ahead"];
}

export const hardCut = (on: boolean | undefined): Cut | undefined =>
  on ? { handOver: handOverScore, driveOver: driveOverScore } : undefined;

export const withAhead = (cut: Cut | undefined, ahead: SearchBudget["ahead"]) =>
  cut && ahead ? { ...cut, ahead } : cut;

async function openingAt(
  game: HeadlessGame,
  index: number
): Promise<HeadlessCommand | undefined> {
  const { candidates } = await enumerateDecision(game, null);
  return candidates[index]?.commands[0];
}

export async function scorePlayout({
  root,
  us,
  index,
  opening,
  seed,
  tuning,
  openingPlan,
  evaluation,
  memo,
  opened,
  deadlineAt,
  cut,
}: ScorePlayoutArgs): Promise<number> {
  const game = await replay(root);
  const dice = game.ctx.rng.captureState();
  game.ctx.rng.restoreState({ ...dice, currentSeed: seed });
  const startScore = { ...game.ctx.gameService.getState().score };
  const ourRoot = ourTurn(game, us);
  const command = opening ?? (await openingAt(game, index));
  if (command) await game.execute(command);

  const policy = createPlannerCoach(tuning);
  if (openingPlan) policy.remember(game, openingPlan);

  const rng = createCoachRng(sampleSeed(seed, index));
  const scored = await finishPlayout({
    game,
    us,
    startScore,
    step: {
      policy,
      rng,
      memo,
      trail: { from: opened ?? null, dice: seed },
    },
    deadlineAt,
    cut,
    ourRoot,
  });
  return scored ?? evaluate(readBoard(game, us), evaluation);
}

interface PlayoutStep {
  policy: PlannerCoach;
  rng: CoachRng;
  memo: PlayoutMemo | undefined;
  trail: { from: Link | null; dice: number };
}

interface FinishPlayoutArgs {
  game: HeadlessGame;
  us: string;
  startScore: GameState["score"];
  step: PlayoutStep;
  deadlineAt: number | undefined;
  cut: Cut | undefined;
  ourRoot: boolean;
}

const ourTurn = (game: HeadlessGame, us: string) =>
  game.ctx.gameService.getState().activeTeamId === us;

async function finishPlayout(
  args: FinishPlayoutArgs
): Promise<number | undefined> {
  const { game, us, startScore, step, deadlineAt, cut } = args;
  let handedOver = false;
  let wasOurs = args.ourRoot;
  const seats = game.ctx.gameService.getSeating().seats.length;
  const ahead = args.ourRoot && seats === 2 ? cut?.ahead : undefined;
  const commands = ((PLAYOUT_COMMANDS * seats) / 2) * (ahead ? 3 : 1);
  let near: number | undefined;
  const settle = (far: number | undefined) => {
    if (near === undefined || far === undefined) return far ?? near;
    return ahead === "blend" ? (near + far) / 2 : far;
  };
  for (let steps = 0; steps < commands; steps++) {
    const ours = ourTurn(game, us);
    handedOver ||= !ours;
    if (pastDeadline(deadlineAt)) return near;
    const over = playoutOver({ game, us, startScore, handedOver });
    if (over && !(ahead && over === "reply")) return settle(stopValue(over, args));
    const value =
      wasOurs && !ours && cut ? cut.handOver(readBoard(game, us)) : null;
    if (value !== null) {
      if (!ahead || near !== undefined) return settle(value);
      near = value;
    }
    wasOurs = ours;
    if (await playStep(game, step)) return near;
  }
  return near;
}

async function chosenCommands(
  game: HeadlessGame,
  policy: PlannerCoach,
  rng: CoachRng
): Promise<readonly HeadlessCommand[] | null> {
  const point = await enumerateDecision(game, null);
  if (point.candidates.length === 0) return null;
  const { index, openPath } = await policy.choose({
    game,
    get snapshot() {
      return game.snapshot();
    },
    point,
    rng,
  });
  const candidate = point.candidates[index];
  if (!candidate)
    throw new RangeError(`Coach selected missing candidate ${String(index)}`);
  const [command] = candidate.commands;
  return openPath && command.type === "move"
    ? [{ ...command, path: openPath }]
    : candidate.commands;
}

const plannedCheaply = (game: HeadlessGame, plan: RetainedPlan | undefined) =>
  game.pendingDecision() !== null ||
  (game.ctx.gameService.getState().activePlayer !== null && travels(plan));

interface FoundStep {
  step: KnownStep;
  certain: boolean;
}

async function stepHere(
  game: HeadlessGame,
  { policy, rng }: PlayoutStep,
  memo: PlayoutMemo
): Promise<FoundStep | null> {
  const plan = policy.memory.get(game);
  const key = plannedCheaply(game, plan) ? null : positionKey(memo, game, plan);
  const known = key === null ? undefined : memo.choices.get(key);
  if (known) {
    memo.hits++;
    return { step: known, certain: true };
  }
  const drawn = { count: 0 };
  const commands = await chosenCommands(game, policy, counted(rng, drawn));
  if (!commands) return null;
  const step = { commands, plan: plainPlan(policy.memory.get(game)) };
  const certain = drawn.count === 0;
  if (certain && key !== null) memo.choices.set(key, step);
  return { step, certain };
}

async function playStep(
  game: HeadlessGame,
  playout: PlayoutStep
): Promise<boolean> {
  const { policy, rng, memo, trail } = playout;
  if (!memo) return playCommands(game, await chosenCommands(game, policy, rng));
  const dice = game.ctx.rng.getSeed();
  const link = trail.dice === dice ? trail.from : null;
  const found = link?.next
    ? { step: link.next, certain: true }
    : await stepHere(game, playout, memo);
  if (!found) return true;
  const { step, certain } = found;
  if (link && certain) link.next = step;
  playout.trail = { from: certain ? step : null, dice };
  restorePlan(policy, game, step.plan);
  return playCommands(game, step.commands);
}

const plainPlan = (plan: RetainedPlan | undefined) =>
  plan && { ...plan, activation: plainActivation(plan.activation) };

function restorePlan(
  policy: PlannerCoach,
  game: HeadlessGame,
  plan: RetainedPlan | undefined
): void {
  if (plan) policy.memory.set(game, plan);
  else policy.memory.delete(game);
}

function counted(rng: CoachRng, drawn: { count: number }): CoachRng {
  return {
    next() {
      drawn.count++;
      return rng.next();
    },
    int(max) {
      drawn.count++;
      return rng.int(max);
    },
    pick(items) {
      drawn.count++;
      return rng.pick(items);
    },
  };
}

interface PlayoutOverArgs {
  game: HeadlessGame;
  us: string;
  startScore: GameState["score"];
  handedOver: boolean;
}

const scoredSince = (
  game: HeadlessGame,
  startScore: GameState["score"],
  team: (id: string) => boolean
) =>
  Object.entries(game.ctx.gameService.getState().score).some(
    ([t, now]) => team(t) && now !== (startScore[t] ?? 0)
  );

type Stop = "drive" | "reply";

function playoutOver({
  game,
  us,
  startScore,
  handedOver,
}: PlayoutOverArgs): Stop | null {
  const state = game.ctx.gameService.getState();
  if (scoredSince(game, startScore, () => true)) return "drive";
  if (state.phase !== GamePhase.PLAY) return "drive";
  const backToUs =
    handedOver && state.activeTeamId === us && !game.pendingDecision();
  return backToUs ? "reply" : null;
}

function receiverAfter(
  game: HeadlessGame,
  us: string,
  startScore: GameState["score"]
): Receiver {
  if (scoredSince(game, startScore, (t) => t === us)) return "them";
  return scoredSince(game, startScore, (t) => t !== us) ? "us" : null;
}

function stopValue(
  stop: Stop,
  { game, us, startScore, cut }: FinishPlayoutArgs
): number | undefined {
  if (stop === "reply" || !cut?.driveOver) return undefined;
  const receiver = receiverAfter(game, us, startScore);
  return cut.driveOver(readBoard(game, us), receiver) ?? undefined;
}

export const sampleSeed = (base: number, sample: number) =>
  (Math.imul(base ^ (sample + 1), 0x9e3779b1) >>> 0) % 2_147_483_647 || 1;

export interface PlayoutRound {
  root: GameFork;
  us: string;
  indices: number[];
  openings?: (HeadlessCommand | undefined)[];
  plans?: Activation[];
  seeds: number[];

  deadlineAt?: number;

  ahead?: boolean;
}

export type Playouts = (round: PlayoutRound) => Promise<number[][]>;

function playoutsHere(
  tuning: Tuning,
  evaluation: EvaluationWeights | undefined,
  cut: Cut | undefined
): Playouts {
  const memoFor = createTurnMemo();
  return async ({ root, us, indices, openings, seeds, deadlineAt, plans, ahead }) => {
    const memo = memoFor(root);
    const opened = indices.map((): Link => ({}));
    const rows: number[][] = [];
    for (const seed of seeds) {
      const row: number[] = [];
      for (const [k, index] of indices.entries()) {
        if (pastDeadline(deadlineAt)) return rows;
        row.push(
          await scorePlayout({
            root: root,
            us: us,
            index: index,
            opening: openings?.[k],
            seed: seed,
            tuning,
            openingPlan: plans?.[k],
            evaluation,
            memo,
            opened: opened[k],
            deadlineAt,
            cut: ahead ? withAhead(cut, "blend") : cut,
          })
        );
      }
      rows.push(row);
    }
    return rows;
  };
}

interface SearchCoachOptions extends Tuning {
  name?: string;
  budget: SearchBudget;
  playouts?: Playouts;
  evaluation?: EvaluationWeights;
  cut?: Cut;
  getReady?: () => void;
}

interface TimeBank {
  turn: string;
  savedMs: number;
}

interface SearchEnvironment {
  budget: SearchBudget;
  playouts: Playouts;
  bank: TimeBank;
}

function turnOf(game: HeadlessGame): string {
  const { turn } = game.ctx.gameService.getState();
  return `${String(turn.isHalf2)}:${String(turn.turnNumber)}:${turn.teamId}`;
}

function openTurn({ budget, bank }: SearchEnvironment, game: HeadlessGame): void {
  const turn = turnOf(game);
  if (bank.turn === turn) return;
  bank.turn = turn;
  bank.savedMs = budget.deadlineMs ?? 0;
}

function deadlineOf(
  { budget, bank }: SearchEnvironment,
  startedAt: number
): number | undefined {
  if (budget.deadlineMs === undefined) return undefined;
  return startedAt + budget.deadlineMs + Math.min(bank.savedMs, budget.deadlineMs);
}

function closeSearch({ budget, bank }: SearchEnvironment, startedAt: number): void {
  if (budget.deadlineMs === undefined) return;
  bank.savedMs = Math.max(0, bank.savedMs + budget.deadlineMs - (Date.now() - startedAt));
}

interface SearchContext {
  root: GameFork;
  us: string;
  rng: CoachRng;
  candidates: readonly Candidate[];
}

interface SearchOption {
  index: number;
  activation?: Activation;
  cost?: number;
}

interface ScoredOption<T> {
  option: T;
  total: number;
  count: number;
  cost: number;
}

const unplayed = <T extends SearchOption>(option: T): ScoredOption<T> => ({
  option,
  total: 0,
  count: 0,
  cost: option.cost ?? 0,
});

const mean = (
  scored: Pick<ScoredOption<unknown>, "total" | "count" | "cost">
) => (scored.count ? scored.total / scored.count - scored.cost : -Infinity);

function contenders<T>(
  alive: ScoredOption<T>[],
  baseline: ScoredOption<T>,
  everyone = false
): ScoredOption<T>[] {
  const kept = [...alive]
    .sort((a, b) => mean(b) - mean(a))
    .slice(0, Math.max(1, alive.length >> 1))
    .filter((option) =>
      everyone ? option !== baseline : mean(option) > mean(baseline)
    );
  return [...kept, baseline];
}

function addRoundScores(
  alive: Pick<ScoredOption<unknown>, "total" | "count">[],
  rows: number[][]
): void {
  for (const row of rows)
    for (const [column, option] of alive.entries()) {
      const score = row[column];
      if (score === undefined)
        throw new RangeError("Playout result omitted an option score");
      option.total += score;
      option.count++;
    }
}

function playoutRound(
  context: SearchContext,
  alive: ScoredOption<SearchOption>[],
  timing: { seeds: number[]; deadlineAt: number | undefined; ahead?: boolean }
): PlayoutRound {
  const plans = alive.flatMap(({ option }) =>
    option.activation ? [option.activation] : []
  );
  return {
    root: context.root,
    us: context.us,
    indices: alive.map(({ option }) => option.index),
    openings: alive.map(
      ({ option }) => context.candidates[option.index]?.commands[0]
    ),
    seeds: timing.seeds,
    ...(timing.deadlineAt !== undefined && { deadlineAt: timing.deadlineAt }),
    ...((plans.length === alive.length) && { plans }),
    ...(timing.ahead && { ahead: true }),
  };
}

const PROBE_SAMPLES = 2;

const allTied = (rows: number[][]) =>
  rows.every((row) => row.every((score) => score === row[0]));

type PlaySamples<T> = (
  alive: ScoredOption<T>[],
  count: number,
  ahead?: boolean
) => Promise<number[][] | null>;

interface Rounds<T> {
  play: PlaySamples<T>;
  baseline: ScoredOption<T>;
  first: number;
  later: number;
  deepen: boolean;
  late: () => boolean;
}

async function playRounds<T>(
  start: ScoredOption<T>[],
  rounds: Rounds<T>
): Promise<ScoredOption<T>[]> {
  let alive = start;
  for (let round = 0; alive.length > 1 && !rounds.late(); round++) {
    const count = round === 0 ? rounds.first : rounds.later;
    const { deepen } = rounds;
    if (!(await rounds.play(alive, count, deepen && round > 0))) break;
    alive = contenders(alive, rounds.baseline, deepen && round === 0);
    if (alive.length === 2 && round > 0) break;
  }
  return alive;
}

function bestOf<T>(alive: ScoredOption<T>[], baseline: ScoredOption<T>): T {
  const rival = [...alive].sort((a, b) => mean(b) - mean(a))[0] ?? baseline;
  return mean(rival) > mean(baseline) ? rival.option : baseline.option;
}

async function searchAmong<T extends SearchOption>(
  context: SearchContext,
  options: readonly [T, ...T[]],
  environment: SearchEnvironment
): Promise<T> {
  const startedAt = Date.now();
  try {
    return await searchUntil(context, options, {
      ...environment,
      deadlineAt: deadlineOf(environment, startedAt),
    });
  } finally {
    closeSearch(environment, startedAt);
  }
}

async function searchUntil<T extends SearchOption>(
  context: SearchContext,
  options: readonly [T, ...T[]],
  {
    budget,
    playouts,
    deadlineAt,
  }: SearchEnvironment & { deadlineAt: number | undefined }
): Promise<T> {
  const base = context.rng.int(2_147_483_647);
  let sampleAt = 0;
  const play: PlaySamples<T> = async (alive, count, ahead = false) => {
    if (count === 0) return [];
    const seeds = Array.from({ length: count }, () =>
      sampleSeed(base, sampleAt++)
    );
    const rows = await playouts(
      playoutRound(context, alive, { seeds, deadlineAt, ahead })
    );
    addRoundScores(alive, rows);
    return rows.length === seeds.length ? rows : null;
  };
  const baseline = unplayed(options[0]);
  const alive = [baseline, ...options.slice(1).map((option) => unplayed(option))];
  const probe = Math.min(PROBE_SAMPLES, budget.samples);
  const probed = await play(alive, probe);
  if (!probed) return bestOf(alive, baseline);
  if (allTied(probed)) return baseline.option;
  const kept = await playRounds(alive, {
    play,
    baseline,
    first: budget.samples - probe,
    later: budget.deepen ?? budget.samples * 2,
    deepen: budget.deepen !== undefined,
    late: () => pastDeadline(deadlineAt),
  });
  return bestOf(kept, baseline);
}

interface SearchPolicy {
  policy: ReturnType<typeof createPlannerCoach>;
  tuning: Tuning;
  environment: SearchEnvironment;
}

function declareOptions(
  context: CoachContext,
  w: Weights,
  size: number
): (Option | RazzleOption)[] {
  const { game, point } = context;
  const plain = shortlist(context, w, size);
  const razzle = bestRazzle({
    board: readBoard(game, point.teamId),
    w,
    candidates: point.candidates,
    picks: plain,
  });
  return razzle ? [...plain.slice(0, size - 1), razzle] : plain;
}

async function declareSearch(
  context: CoachContext,
  { policy, tuning, environment }: SearchPolicy
): Promise<CoachChoice> {
  const { game, point } = context;
  const w = plannerWeights(context, tuning);
  const size = environment.budget.options;
  const [first, ...rest] = declareOptions(context, w, size);
  if (!first || rest.length === 0) return policy.choose(context);
  const pick = await searchAmong(
    {
      root: { save: game.matchSave(), since: [] },
      us: point.teamId,
      rng: context.rng,
      candidates: point.candidates,
    },
    [first, ...rest],
    environment
  );
  policy.remember(game, pick.activation);
  return { index: pick.index, note: noteFor(pick.activation) };
}

async function answerSearch(
  context: CoachContext,
  { policy, environment }: SearchPolicy
): Promise<CoachChoice> {
  const { game, point } = context;
  const planned = await policy.choose(context);
  const root = game.fork();
  if (point.candidates.length < 2 || !root) return planned;
  if (stateChecksum(await replay(root)) !== stateChecksum(game)) {
    console.warn("[Search] a fork did not replay; the planner answers");
    return planned;
  }
  const rivals = point.candidates
    .map((_, i) => i)
    .filter((i) => i !== planned.index)
    .slice(0, environment.budget.options - 1)
    .map((index) => ({ index }));
  const best = await searchAmong(
    { root, us: point.teamId, rng: context.rng, candidates: point.candidates },
    [{ index: planned.index }, ...rivals],
    environment
  );
  return best.index === planned.index ? planned : { index: best.index };
}

const tuningOf = ({ weights, rosters, gameTypes }: Tuning): Tuning => ({
  ...(weights && { weights }),
  ...(rosters && { rosters }),
  ...(gameTypes && { gameTypes }),
});

export function createSearchCoach(options: SearchCoachOptions): Coach {
  const tuning = tuningOf(options);
  const policy = createPlannerCoach(tuning);
  const bank = { turn: "", savedMs: 0 };
  const playouts =
    options.playouts ??
    playoutsHere(
      tuning,
      options.evaluation,
      options.cut ?? withAhead(hardCut(options.budget.cutAtHandOver), options.budget.ahead)
    );
  return {
    name: options.name ?? "search",
    carryPlan(from) {
      const plan = structuredClone(plainPlan(policy.memory.get(from)));
      return (to) => {
        restorePlan(policy, to, plan);
      };
    },
    async choose(context: CoachContext): Promise<CoachChoice> {
      const { game, point } = context;
      game.keepForks();
      const environment = { budget: budgetFor(options.budget, game), bank, playouts };
      const search = { policy, tuning, environment };
      openTurn(environment, game);
      if (point.phase !== GamePhase.PLAY) {
        options.getReady?.();
        return policy.choose(context);
      }
      if (point.pending) return answerSearch(context, search);
      if (game.ctx.gameService.getState().activePlayer)
        return policy.choose(context);
      return declareSearch(context, search);
    },
  };
}

async function playCommands(
  game: HeadlessGame,
  commands: readonly HeadlessCommand[] | null
): Promise<boolean> {
  if (!commands) return true;
  let refused = false;
  for (const command of commands) {
    const result = await game.execute(command);
    refused ||= !result.ok;
  }
  return refused;
}
