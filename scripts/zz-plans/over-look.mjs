// over-look.mjs <files...>: what the picked plan adds on fresh dice, for the planner and for Hard. The deciding line is HP-P or HT-P against HT-T
import { readFileSync } from "node:fs";
const sets = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f, "utf8")));
const all = sets.flatMap((d) => d.games.flatMap((g) => g.rows.map((r) => ({ ...r, game: g.seed, gt: g.gameType })))), picked = all.filter((r) => r.pick !== "today");
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const ci = (vals, rs) => { const by = new Map(); vals.forEach((v, i) => by.set(rs[i].game, [...(by.get(rs[i].game) ?? []), v])); const m = mean(vals); let s = 0; for (const g of by.values()) s += g.reduce((a, b) => a + (b - m), 0) ** 2; return `${m >= 0 ? "+" : ""}${m.toFixed(3)} ± ${((1.96 * Math.sqrt(s)) / vals.length).toFixed(3)}`; };
const gap = (r, a, b) => (r.pick === "today" ? 0 : mean(r.arms[a].map((x, j) => (x ?? r.lead) - (r.arms[b][j] ?? r.lead))));
const line = (label, a, b) => console.log(label.padEnd(52), "every position", ci(all.map((r) => gap(r, a, b)), all), "  when picked", ci(picked.map((r) => gap(r, a, b)), picked));
console.log(`${all.length} positions, ${new Set(all.map((r) => r.game)).size} games, a plan picked in ${picked.length}\n`);
console.log("Planner"); line("plan for this turn only", "P-T", "T-T"); line("plan from the next turn on", "T-P", "T-T"); line("plan for the rest of the half", "P-P", "T-T");
console.log("\nHard plays this turn, the planner the rest"); line("Hard itself over the planner's turn", "HT-T", "T-T"); line("plan for Hard's turn only", "HP-T", "HT-T"); line("plan from the next turn on", "HT-P", "HT-T"); line("plan for the rest of the half", "HP-P", "HT-T");
console.log("\nBy plan, for the rest of the half"); for (const p of [...new Set(picked.map((r) => r.pick))].sort()) { const rs = picked.filter((r) => r.pick === p); console.log(p.padEnd(10), String(rs.length).padStart(4), "planner", ci(rs.map((r) => gap(r, "P-P", "T-T")), rs), "  Hard", ci(rs.map((r) => gap(r, "HP-P", "HT-T")), rs)); }
