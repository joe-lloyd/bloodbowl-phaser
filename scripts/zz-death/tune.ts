// tune.ts <out> <base json> <sigma> <first seed> <count>: planner matches, two seats at +delta and two at -delta in the log of every price
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { deathbowlComputerTeams } from "../../src/game/deathbowl/computerTeams";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { rostersFor } from "../../src/simulation/commands/fourSeat";
import { runFourSeatMatch } from "../../src/simulation/fourSeat";
import { createCoachRng } from "../../src/simulation/rng";
console.log = console.info = console.debug = console.warn = () => undefined;
const [out, baseText, sigma, first, count] = process.argv.slice(2) as string[];
const base: Record<string, number> = { ...DEFAULT_WEIGHTS, ...JSON.parse(baseText!) };
const SKIP = new Set(["kickDepth", "kickWide", "seasonInjury", "hurtRate", "sendOffRate", "lateProgress", "wallSide"]);
export const NAMES = Object.keys(base).filter((n) => base[n]! > 0 && !SKIP.has(n));
const PAIRS = [[0, 2], [1, 3], [0, 1], [2, 3], [1, 2], [3, 0]];
const normal = (r: { next(): number }) => Math.sqrt(-2 * Math.log(1 - r.next())) * Math.cos(2 * Math.PI * r.next());
mkdirSync(path.dirname(out!), { recursive: true });
for (let seed = Number(first); seed < Number(first) + Number(count); seed++) {
  const rng = createCoachRng(seed ^ 0x5e_ed), delta = NAMES.map(() => normal(rng) * Number(sigma));
  const at = (sign: number) => Object.fromEntries(Object.entries(base).map(([n, v]) => { const i = NAMES.indexOf(n); const x = i < 0 ? v : v * Math.exp(sign * delta[i]!); return [n, ["safeScore", "safeMove", "sureBlock", "pickupMin"].includes(n) ? Math.min(0.99, x) : x]; }));
  const plus = PAIRS[seed % 6]!, coach = (s: number) => createPlannerCoach({ weights: at(plus.includes(s) ? 1 : -1) as any });
  const teams = seed % 2 ? deathbowlComputerTeams(4, [], () => rng.next()) : undefined;
  const run = await runFourSeatMatch({ seed, rosters: teams ? (teams.map((t) => t.rosterName) as any) : rostersFor(seed), ...(teams && { teams }), coaches: [coach(0), coach(1), coach(2), coach(3)] });
  const mean = (v: readonly number[], isPlus: boolean) => [0, 1, 2, 3].filter((s) => plus.includes(s) === isPlus).reduce((sum, s) => sum + v[s]! / 2, 0);
  appendFileSync(out!, JSON.stringify({ seed, d: delta.map((x) => +x.toFixed(4)), points: mean(run.points, true) - mean(run.points, false), places: mean(run.places, false) - mean(run.places, true), td: mean(run.touchdowns, true) - mean(run.touchdowns, false), all: run.points.reduce((a, b) => a + b, 0) / 4 }) + "\n");
}
void readFileSync;
