import { type Gain, type Held, type PassChance, type ProbedMatch, type ProbedTeam, type TeamLog } from "./observations";

const CLEAR = 2;
const GAME_CLEAR = 3;

const better = (gain: Gain | null, sigmas = CLEAR) => gain !== null && gain.diff > 0 && gain.diff > sigmas * gain.se;
const worse = (gain: Gain | null) => gain !== null && gain.diff < 0 && -gain.diff > CLEAR * gain.se;

const ZERO = {
  matches: 0,
  compared: 0,
  offered: 0,
  real: 0,
  realTurns: 0,
  realMatches: 0,
  declared: 0,
  declaredMatches: 0,
  throws: 0,
  completions: 0,
  completedMatches: 0,
  handoffs: 0,
  receiverMoves: 0,
  shortlist: 0,
  hardRuns: 0,
  hardPasses: 0,
  hardHandoffs: 0,
  oracleRuns: 0,
  oracleBetter: 0,
  oracleWorse: 0,
  oracleDiff: 0,
  oracleRan: 0,
  oracleTurns: 0,
  oracleTurnsBetter: 0,
  oracleTurnGain: 0,
  oracleMatches: 0,
  rushChances: 0,
  rushTook: 0,
  rushOracle: 0,
  rushBetter: 0,
  rushWorse: 0,
  rushDiff: 0,
  halves: 0,
  halvesScored: 0,
  runOpen: 0,
  transferOnly: 0,
  transferTried: 0,
  transferScored: 0,
  noWay: 0,
  shortOne: 0,
  shortTwo: 0,
};

export type Count = keyof typeof ZERO;

const COUNTS = Object.keys(ZERO).filter((key): key is Count => key in ZERO);

export interface Tally {
  counts: Record<Count, number>;
  reasons: Record<string, number>;
  reasonTurns: Record<string, number>;
  reasonGain: Record<string, number>;
}

const emptyTally = (): Tally => ({
  counts: { ...ZERO },
  reasons: {},
  reasonTurns: {},
  reasonGain: {},
});

const bump = (into: Record<string, number>, key: string, by = 1) => {
  into[key] = (into[key] ?? 0) + by;
};

function turnsOf(chances: readonly PassChance[]): PassChance[][] {
  const out: PassChance[][] = [];
  let current: PassChance[] = [];
  for (const chance of chances) {
    if (current[0]?.turn !== chance.turn) out.push((current = []));
    current.push(chance);
  }
  return out;
}

function addChance({ counts, reasons }: Tally, chance: PassChance): void {
  bump(reasons, chance.reason);
  counts.shortlist += Number(chance.shortlistPass);
  counts.hardRuns += Number(chance.hard !== null);
  counts.hardPasses += Number(chance.hard === "pass");
  counts.hardHandoffs += Number(chance.hard === "handoff");
  counts.oracleRuns += Number(chance.oracle !== null);
  counts.oracleBetter += Number(better(chance.oracle));
  counts.oracleWorse += Number(worse(chance.oracle));
  counts.oracleDiff += chance.oracle?.diff ?? 0;
  counts.oracleRan += chance.oracle?.ran ?? 0;
}

function addTurn(t: Tally, turn: readonly PassChance[]): void {
  let best: PassChance | null = null;
  for (const chance of turn)
    if (chance.oracle && (!best?.oracle || chance.oracle.diff > best.oracle.diff)) best = chance;
  if (!best?.oracle) return;
  t.counts.oracleTurns++;
  if (!better(best.oracle)) return;
  t.counts.oracleTurnsBetter++;
  t.counts.oracleTurnGain += best.oracle.diff;
  bump(t.reasonTurns, best.reason);
  bump(t.reasonGain, best.reason, best.oracle.diff);
}

function addPasses(t: Tally, chances: readonly PassChance[]): void {
  const turns = turnsOf(chances);
  t.counts.real += chances.length;
  t.counts.realTurns += turns.length;
  t.counts.realMatches += Number(chances.length > 0);
  for (const chance of chances) addChance(t, chance);
  for (const turn of turns) addTurn(t, turn);
  t.counts.oracleMatches += Number(chances.some((chance) => better(chance.oracle, GAME_CLEAR)));
}

function addRushes({ counts }: Tally, log: TeamLog): void {
  for (const rush of log.rushChances) {
    counts.rushChances++;
    counts.rushTook += Number(rush.took === true);
    counts.rushOracle += Number(rush.oracle !== null);
    counts.rushBetter += Number(better(rush.oracle));
    counts.rushWorse += Number(worse(rush.oracle));
    counts.rushDiff += rush.oracle?.diff ?? 0;
  }
}

function addHalves({ counts }: Tally, log: TeamLog): void {
  for (const half of log.halfEnds) {
    const transfer = half.handoff || half.pass || half.deep;
    counts.halves++;
    counts.halvesScored += Number(half.scored);
    counts.runOpen += Number(half.run);
    counts.noWay += Number(!half.run && !transfer);
    counts.shortOne += Number(half.shortBy === 1);
    counts.shortTwo += Number(half.shortBy === 2);
    if (half.run || !transfer) continue;
    counts.transferOnly++;
    counts.transferTried += Number(half.transferTried);
    counts.transferScored += Number(half.scored);
  }
}

function addTeam(t: Tally, { log, telemetry }: ProbedTeam, compared: boolean): void {
  const { counts } = t;
  const { tallies } = telemetry;
  counts.matches++;
  counts.compared += Number(compared);
  counts.offered += log.offered;
  counts.declared += log.standardPasses;
  counts.declaredMatches += Number(log.standardPasses > 0);
  counts.throws += tallies.passes;
  counts.completions += tallies.completions;
  counts.completedMatches += Number(tallies.completions > 0);
  counts.handoffs += tallies.handoffs;
  counts.receiverMoves += log.receiverMoves;
  addPasses(t, log.passChances);
  addRushes(t, log);
  addHalves(t, log);
}

export type Tallies = Map<string, Map<string, Tally>>;

function groupOf(match: ProbedMatch, side: number, held: Held | null): string {
  const holds = held?.get(`${match.gameType}/${String(match.seed)}`)?.[side];
  if (holds === undefined) return match.gameType;
  return `${match.gameType}, ${holds ? "Set Piece held" : "no Set Piece"}`;
}

export function tallyAll(matches: readonly ProbedMatch[], held: Held | null): Tallies {
  const out: Tallies = new Map();
  for (const match of matches)
    for (const [side, team] of match.teams.entries()) {
      const group = groupOf(match, side, held);
      const byRoster = out.get(group) ?? new Map<string, Tally>();
      out.set(group, byRoster);
      const t = byRoster.get(team.log.roster) ?? emptyTally();
      byRoster.set(team.log.roster, t);
      addTeam(t, team, match.compared);
    }
  return out;
}

export function total(byRoster: ReadonlyMap<string, Tally>): Tally {
  const sum = emptyTally();
  for (const t of byRoster.values()) {
    for (const name of COUNTS) sum.counts[name] += t.counts[name];
    for (const [key, n] of Object.entries(t.reasons)) bump(sum.reasons, key, n);
    for (const [key, n] of Object.entries(t.reasonTurns)) bump(sum.reasonTurns, key, n);
    for (const [key, n] of Object.entries(t.reasonGain)) bump(sum.reasonGain, key, n);
  }
  return sum;
}
