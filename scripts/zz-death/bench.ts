import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { deathbowlComputerTeams } from "../../src/game/deathbowl/computerTeams";
import { rostersFor } from "../../src/simulation/commands/fourSeat";
import { runFourSeatMatch } from "../../src/simulation/fourSeat";
import { createCoachRng } from "../../src/simulation/rng";
import { GameEventNames } from "../../src/types/events";
import type { Coach } from "../../src/simulation/coach";
import { coachOf, type Spec } from "./coaches";
const say = console.error.bind(console);
console.log = console.info = console.debug = console.warn = () => undefined;
const [out, aText, bText, seedText, legText] = process.argv.slice(2) as string[];
const A: Spec = JSON.parse(aText!), B: Spec = JSON.parse(bText!), seed = Number(seedText), leg = Number(legText);
const PAIRS = [[0, 2], [1, 3], [0, 1], [2, 3], [1, 2], [3, 0]] as const;
export function table(seed: number) {
  if (seed % 2 === 0) return { rosters: rostersFor(seed) };
  const rng = createCoachRng(seed ^ 0xca_7a), teams = deathbowlComputerTeams(4, [], () => rng.next());
  return { rosters: teams.map((t) => t.rosterName) as any, teams };
}
const pair: readonly number[] = PAIRS[seed % 6]!, isA = (s: number) => pair.includes(s) === (leg === 0);
const ms = [0, 0, 0, 0], reasons: Record<string, number>[] = [{}, {}, {}, {}];
let hooked = false;
const seatCoach = (seat: number): Coach => {
  const inner = coachOf(isA(seat) ? A : B);
  return { ...inner, name: inner.name, async choose(c: any) {
    if (!hooked) { hooked = true; c.game.ctx.eventBus.on(GameEventNames.PointsAwarded, ({ teamId, reason, points }: any) => { const r = reasons[Number(teamId.replace(/\D/g, ""))]!; r[reason] = (r[reason] ?? 0) + points; }); }
    const t = performance.now(); const pick = await inner.choose(c); ms[seat]! += performance.now() - t; return pick;
  } };
};
const t0 = Date.now();
const run = await runFourSeatMatch({ seed, ...table(seed), coaches: [seatCoach(0), seatCoach(1), seatCoach(2), seatCoach(3)] });
mkdirSync(path.dirname(out!), { recursive: true });
appendFileSync(out!, JSON.stringify({ seed, leg, a: [0, 1, 2, 3].filter(isA), rosters: run.rosters, phase: run.final.phase, points: run.points, places: run.places, touchdowns: run.touchdowns, reasons, ms: ms.map(Math.round), wall: Date.now() - t0, findings: run.findings.map((f) => `${f.kind}/${f.key}`) }) + "\n");
say(`seed ${seed}/${leg}: ${run.points.join("/")} ${((Date.now() - t0) / 1000).toFixed(0)} s`);
void existsSync; void readFileSync;
