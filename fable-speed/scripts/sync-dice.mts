import { runMatch, createSimGame } from "../../src/simulation/runMatch";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { DiceController } from "../../src/game/controllers/DiceController";
import { RosterName } from "../../src/types/Team";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
console.log = () => {}; console.info = () => {}; console.debug = () => {}; console.warn = () => {};
let KEY = "raw";
const norm = (s: string) => s.replace(/ for .*| \(.*|: .*/g, "");
for (const name of ["rollD3","tossCoin","rollD6","rollMultipleD6","roll2D6","rollLowerOf2D6","rollD8","rollMultipleD8","rollD16","rollBlockDice","rollSkillCheck","rollArmorCheck","rollInjury"]) {
  const proto: any = DiceController.prototype; const orig = proto[name];
  proto[name] = function (...args: any[]) {
    const a0 = args[0]; let reason = name; let team = "";
    if (typeof a0 === "string") reason = a0; else if (a0 && typeof a0 === "object") { reason = a0.reason ?? a0.rollType ?? name; team = a0.teamId ?? ""; }
    for (const a of args.slice(1)) if (typeof a === "string" && /^team\d/.test(a)) team = a;
    const prev = KEY; KEY = name + ":" + norm(String(reason)) + ":" + team;
    try { return orig.apply(this, args); } finally { KEY = prev; }
  };
}
function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}
function syncDice(game: any, seed: number) {
  const rng = game.ctx.rng; const counters = new Map<string, number>();
  rng.rollMultipleDice = (count: number, sides: number) => {
    const st = game.ctx.gameService.getState();
    const ctx = `${st.phase}|${st.turn?.isHalf2 ? 1 : 0}|${st.turn?.turnNumber}|${st.turn?.teamId}|${KEY}`;
    const n = counters.get(ctx) ?? 0; counters.set(ctx, n + 1);
    const out: number[] = [];
    for (let i = 0; i < count; i++) out.push(1 + (hash32(`${seed}|${ctx}|${n}|${i}`) % sides));
    return out;
  };
  rng.rollDie = (sides: number) => rng.rollMultipleDice(1, sides)[0];
}
const [pairsArg, seedBase, outArg] = process.argv.slice(2);
const pairs = Number(pairsArg);
const R = RosterName as any;
const MATCHUPS = [["HUMAN","ORC"],["SKAVEN","DWARF"],["WOOD_ELF","CHAOS_CHOSEN"],["DARK_ELF","NORSE"],["LIZARDMEN","HUMAN"],["ORC","SKAVEN"],["DWARF","WOOD_ELF"]].filter(([a, b]) => R[a!] && R[b!]);
const candidate = () => createPlannerCoach({ weights: { ...DEFAULT_WEIGHTS, turnoverBase: 16, safeMove: 0.88 } });
const frozen = () => createPlannerCoach();
const rows: any[] = [];
for (const mode of ["plain", "sync"]) {
  for (let j = 0; j < pairs; j++) {
    const seed = Number(seedBase) + j; const m = MATCHUPS[j % MATCHUPS.length]!;
    const rosters = [R[m[0]!], R[m[1]!]] as [RosterName, RosterName];
    const legs: any[] = [];
    for (const leg of [0, 2]) {
      const game = createSimGame(seed, rosters, 3, "sevens-lineup", "sevens" as any);
      if (mode === "sync") syncDice(game, seed);
      const coaches = leg === 0 ? [candidate(), frozen()] : [frozen(), candidate()];
      const rec = await runMatch({ seed, rosters, coaches, game, inducements: false, maxCommands: 6000 } as any);
      const h = createHash("sha1").update(JSON.stringify(rec.steps.map((s: any) => s.command))).digest("hex").slice(0, 10);
      legs.push({ score: rec.final.score, steps: rec.steps.length, h, findings: rec.findings.length, phase: rec.final.phase });
    }
    const pts = (s: [number, number]) => (s[0] > s[1] ? 1 : s[0] === s[1] ? 0.5 : 0);
    rows.push({ mode, seed, m, a0: pts(legs[0].score), a2: pts(legs[1].score), s0: legs[0].score, s2: legs[1].score, same: legs[0].h === legs[1].h, f: legs[0].findings + legs[1].findings, phase: legs[0].phase });
    process.stderr.write(`${mode} ${seed} ${m.join("-")} leg0=${legs[0].score.join("-")} leg2=${legs[1].score.join("-")} identical=${legs[0].h === legs[1].h} findings=${legs[0].findings + legs[1].findings}\n`);
  }
}
writeFileSync(outArg!, JSON.stringify(rows));
for (const mode of ["plain", "sync"]) {
  const r = rows.filter((x) => x.mode === mode); const div = r.filter((x) => !x.same);
  const same = div.filter((x) => x.a0 === x.a2).length;
  const tdGap = div.reduce((s, x) => s + Math.abs((x.s0[0] - x.s0[1]) - (x.s2[0] - x.s2[1])), 0) / Math.max(1, div.length);
  const exact = div.filter((x) => x.s0[0] === x.s2[0] && x.s0[1] === x.s2[1]).length;
  process.stderr.write(`${mode}: pairs=${r.length} diverged=${div.length} | of diverged: same result for team A in both legs ${same}/${div.length}, same exact score ${exact}/${div.length}, mean |TD-margin gap| ${tdGap.toFixed(2)}\n`);
}
