// fourLegend.ts <out> <first seed> <seeds>: Deathbowl, two seats of the planned Legend against two of today's, on three worker threads with the game's time limit
import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { createWorkerSearchCoach } from "../../src/simulation/ai/workerSearchCoach";
import type { SearchReply, SearchRequest } from "../../src/simulation/ai/searchJobs";
import { rostersFor } from "../../src/simulation/commands/fourSeat";
import { runFourSeatMatch } from "../../src/simulation/fourSeat";
import { watchLead } from "../coach/clearLead";
const say = console.error.bind(console); console.log = console.info = console.debug = console.warn = () => undefined;
class SearchThread extends EventTarget { private readonly thread = new Worker(new URL("../../src/simulation/ai/searchThread.ts", import.meta.url)); constructor() { super(); this.thread.on("message", (data: SearchReply) => { this.dispatchEvent(new MessageEvent("message", { data })); }); this.thread.on("error", () => { this.dispatchEvent(new Event("error")); }); } postMessage(r: SearchRequest) { this.thread.postMessage(r); } terminate() { void this.thread.terminate(); } }
const [out, first, seeds] = process.argv.slice(2) as string[]; mkdirSync(path.dirname(out!), { recursive: true });
const coachOf = (budget: any) => createWorkerSearchCoach({ budget, workers: 3, createWorker: () => new SearchThread() as any });
const planned = coachOf({ samples: 24, options: 10, deadlineMs: 4000, cutAtHandOver: true, deathbowl: { samples: 24, options: 8 } }), today = coachOf({ samples: 16, options: 4, deadlineMs: 4000 });
const PAIRS = [[0, 2], [1, 3], [0, 1], [2, 3], [1, 2], [3, 0]], lead = watchLead(Number(seeds)); const total = { p: [0, 0], w: [0, 0], ms: [0, 0], n: 0 }; const gains: number[] = [], places: number[] = [];
for (let s = 0; s < Number(seeds); s++) { const seed = Number(first) + s; let gain = 0, place = 0;
  for (const leg of [0, 1]) { const isNew = (seat: number) => PAIRS[seed % 6]!.includes(seat) === (leg === 0);
    const seat = (n: number): any => { const c = isNew(n) ? planned : today; return { ...c, async choose(x: any) { const t = performance.now(), pick = await c.choose(x); total.ms[isNew(n) ? 0 : 1]! += performance.now() - t; return pick; } }; };
    const run = await runFourSeatMatch({ seed, rosters: rostersFor(seed), coaches: [seat(0), seat(1), seat(2), seat(3)] }), side = (v: readonly number[], a: boolean) => [0, 1, 2, 3].filter((x) => isNew(x) === a).reduce((sum, x) => sum + v[x]! / 2, 0);
    gain += (side(run.points, true) - side(run.points, false)) / 2; place += (side(run.places, false) - side(run.places, true)) / 2; total.p[0]! += side(run.points, true); total.p[1]! += side(run.points, false); total.n++;
    appendFileSync(out!, JSON.stringify({ seed, leg, points: run.points, places: run.places }) + "\n"); }
  gains.push(gain); places.push(place); const ci = (v: number[]) => { const m = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, v.length - 1)); return `${m >= 0 ? "+" : ""}${m.toFixed(2)} +- ${((1.96 * sd) / Math.sqrt(v.length)).toFixed(2)}`; };
  say(`${s + 1} seeds: planned ${(total.p[0]! / total.n).toFixed(1)} points, today ${(total.p[1]! / total.n).toFixed(1)}; more points ${ci(gains)}, better place ${ci(places)}; thinking a match ${(total.ms[0]! / total.n / 2000).toFixed(0)} s against ${(total.ms[1]! / total.n / 2000).toFixed(0)} s a seat`); if (lead.record(s, gain)) break; }
planned.close(); today.close(); process.exit(0);
