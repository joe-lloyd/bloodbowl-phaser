import { appendFileSync, readFileSync } from "node:fs";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { enumerateDecision } from "../../../src/simulation/candidates";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import { BUDGETS, createSearchCoach, withoutDeadline } from "../../../src/simulation/ai/search";
import { createCoachRng } from "../../../src/simulation/rng";
import { flag } from "./flag";

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;
console.warn = () => undefined;

const args = process.argv.slice(2);
const roots = readFileSync(flag(args, "roots", ""), "utf8").split("\n").filter((l) => l.trim());
const from = Number(flag(args, "from", "0"));
const count = Number(flag(args, "count", "25"));
const label = flag(args, "label", "tree");
const out = flag(args, "out", "sim-results/deep-time/time.jsonl");
const PLANNER_REPS = 5;

async function contextOf(save: unknown, seed: number) {
  const game = new HeadlessGame({ matchSave: save as never, lazySnapshots: true });
  const point = await enumerateDecision(game, null);
  return { game, point, get snapshot() { return game.snapshot(); }, rng: createCoachRng(seed) };
}

for (const line of roots.slice(from, from + count)) {
  const root = JSON.parse(line) as { gameType: string; seed: number; root: number; teamId: string; save: unknown };
  const first = await contextOf(root.save, root.seed);
  if (first.point.teamId !== root.teamId || first.point.pending) continue;
  let planner = 0;
  for (let i = 0; i < PLANNER_REPS; i++) {
    const context = await contextOf(root.save, root.seed);
    const started = performance.now();
    await createPlannerCoach().choose(context);
    planner += performance.now() - started;
  }
  const context = await contextOf(root.save, (root.seed ^ (root.root * 7919)) >>> 0);
  const started = performance.now();
  const choice = await createSearchCoach({ budget: withoutDeadline(BUDGETS.hard) }).choose(context);
  const hard = performance.now() - started;
  appendFileSync(out, JSON.stringify({ tree: label, gameType: root.gameType, seed: root.seed, root: root.root, plannerMs: Math.round((planner / PLANNER_REPS) * 100) / 100, hardMs: Math.round(hard * 10) / 10, pick: choice.index }) + "\n");
}
