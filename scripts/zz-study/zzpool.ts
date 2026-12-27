import { performance } from "node:perf_hooks";
import { BUDGETS, type SearchBudget } from "./src/simulation/ai/search";
import { createWorkerSearchCoach } from "./src/simulation/ai/workerSearchCoach";
import { createPlannerCoach } from "./src/simulation/ai/planner";
import { gameTypeRules } from "./src/game/variants/gameTypeRules";
import { playStudyGame } from "./scripts/coach/catalogue-study/play";
import { labInventory } from "./scripts/coach/policy-lab/teams";
import { pairLegs } from "./scripts/coach/policy-study/schedule";
import { Worker } from "node:worker_threads";
import { createHash } from "node:crypto";
class Thread extends EventTarget {
  thread = new Worker(process.env["ZZ_WORKER"]!);
  constructor() { super(); this.thread.on("message", (data) => this.dispatchEvent(new MessageEvent("message", { data }))); this.thread.on("error", (e) => { console.error("worker", e); this.dispatchEvent(new Event("error")); }); }
  postMessage(r: any) { this.thread.postMessage(r); }
  terminate() { void this.thread.terminate(); }
}
const say = console.log.bind(console);
console.log = console.info = console.debug = console.warn = () => undefined;
const [shape, threads, units] = [process.argv[2]!, Number(process.argv[3]), Number(process.argv[4])];
const [samples, options] = shape.split("x").map(Number) as [number, number];
const budget: SearchBudget = { ...BUDGETS.hard, samples, options }; delete budget.deadlineMs;
const coach = createWorkerSearchCoach({ budget, workers: threads, createWorker: () => new Thread() as any });
const ms: number[] = []; const hashes: string[] = [];
const timed = { ...coach, async choose(c: any) { const t = performance.now(); const pick = await coach.choose(c); if (c.point.phase === "PLAY" || true) ms.push(performance.now() - t); return pick; } };
for (const gameType of ["sevens", "street-bowl", "gutter-bowl", "beach-bowl"] as const)
  for (let unit = 0; unit < units; unit++) {
    const variants = labInventory(gameType), n = variants.length, teams = new Map(variants.map((v) => [v.id, v.team])), { venues } = gameTypeRules(gameType);
    const job: any = pairLegs({ a: variants[(unit * 41 + 7) % n]!, b: variants[(unit * 41 + 19) % n]!, pair: `z${unit}`, seed: 7100 + unit }, { smoke: false, seedBase: 0, receivingBalance: false })[unit % 4]!;
    const { ms: _, ...kept } = (await playStudyGame({ ...job, inducements: true, format: { gameType, venue: venues[unit % venues.length] ?? venues[0] } }, "zz", { teams: [structuredClone(teams.get(job.variantIds[0])), structuredClone(teams.get(job.variantIds[1]))] as any, coaches: [timed as any, createPlannerCoach({})], trace: false })) as any;
    hashes.push(createHash("sha1").update(JSON.stringify(kept)).digest("hex").slice(0, 6));
  }
coach.close();
const big = ms.filter((v) => v > 5).sort((a, b) => a - b); const q = (p: number) => big[Math.floor(p * (big.length - 1))]!.toFixed(0);
say(`${shape} on ${threads} threads: ${(ms.reduce((a, b) => a + b, 0) / 1000 / hashes.length).toFixed(1)} s a game waiting; searches ${big.length}, median ${q(0.5)} ms, p90 ${q(0.9)}, p99 ${q(0.99)}, over 1.5 s ${(100 * big.filter((v) => v > 1500).length / big.length).toFixed(1)}%; games ${hashes.join(" ")}`);
