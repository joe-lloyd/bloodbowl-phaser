import type { GameFork } from "../../../src/headless/HeadlessGame";
import type { Activation } from "../../../src/simulation/ai/activations";
import {
  type PlayoutRound,
  type PlayoutTrace,
  type Playouts,
  sampleSeed,
  tracePlayout,
} from "../../../src/simulation/ai/search";
import type { Coach } from "../../../src/simulation/coach";

interface LoggedSearch {
  id: number;
  side: 0 | 1;
  options: number[];
  plans: Activation[] | undefined;
  rounds: number[][];
  choice: number | null;
  ms: number;
}

interface LoggedRow {
  search: number;
  seed: number;
  twin: boolean;
  traces: PlayoutTrace[];
}

const TWIN_EVERY = 4;
const TWIN_SAMPLES = 24;
const TWIN_SALT = 0x5b_d1_e9_95;

export interface SearchLog {
  searches: LoggedSearch[];
  rows: LoggedRow[];
}

export const emptyLog = (): SearchLog => ({ searches: [], rows: [] });

function openSearch(
  log: SearchLog,
  round: PlayoutRound,
  side: 0 | 1
): LoggedSearch {
  const search: LoggedSearch = {
    id: log.searches.length,
    side,
    options: round.indices,
    plans: round.plans,
    rounds: [],
    choice: null,
    ms: 0,
  };
  log.searches.push(search);
  return search;
}

async function traceRow(
  round: PlayoutRound,
  search: LoggedSearch,
  seed: number
): Promise<PlayoutTrace[]> {
  const traces: PlayoutTrace[] = [];
  for (const [k, index] of search.options.entries())
    traces.push(
      await tracePlayout({
        root: round.root,
        us: round.us,
        index,
        seed,
        openingPlan: search.plans?.[k],
      })
    );
  return traces;
}

function positionsOf(round: PlayoutRound, search: LoggedSearch): number[] {
  const { plans } = search;
  if (plans && round.plans)
    return round.plans.map((plan) => plans.indexOf(plan));
  return round.indices.map((index) => search.options.indexOf(index));
}

function finalsFor(
  positions: readonly number[],
  traces: readonly PlayoutTrace[]
): number[] {
  return positions.map((at) => {
    const trace = traces[at];
    if (!trace) throw new RangeError("A round named an option outside its search");
    return trace.final;
  });
}

async function traceTwin(
  log: SearchLog,
  round: PlayoutRound,
  search: LoggedSearch
): Promise<void> {
  const first = round.seeds[0] ?? 0;
  for (let i = 0; i < TWIN_SAMPLES; i++) {
    const seed = sampleSeed(first ^ TWIN_SALT, i);
    const traces = await traceRow(round, search, seed);
    log.rows.push({ search: search.id, seed, twin: true, traces });
  }
}

export function loggingPlayouts(log: SearchLog, side: 0 | 1): Playouts {
  const open = new WeakMap<GameFork, LoggedSearch>();
  return async (round) => {
    const known = open.get(round.root);
    const search = known ?? openSearch(log, round, side);
    open.set(round.root, search);
    if (!known && search.id % TWIN_EVERY === 0)
      await traceTwin(log, round, search);
    const started = performance.now();
    const positions = positionsOf(round, search);
    search.rounds.push(positions);
    const rows: number[][] = [];
    for (const seed of round.seeds) {
      const traces = await traceRow(round, search, seed);
      log.rows.push({ search: search.id, seed, twin: false, traces });
      rows.push(finalsFor(positions, traces));
    }
    search.ms += performance.now() - started;
    return rows;
  };
}

export function recordingChoices(coach: Coach, log: SearchLog): Coach {
  return {
    name: coach.name,
    async choose(context) {
      const before = log.searches.length;
      const choice = await coach.choose(context);
      const last = log.searches.at(-1);
      if (last && log.searches.length > before) last.choice = choice.index;
      return choice;
    },
  };
}
