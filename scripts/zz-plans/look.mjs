// look.mjs <files...>: what a whole plan gains over today's play, judged on dice the pick never saw
import { readFileSync } from "node:fs";
const sets = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f, "utf8")));
const names = sets[0].names, rows = sets.flatMap((d) => d.games.flatMap((g) => g.rows.map((r) => ({ ...r, game: g.seed, gt: g.gameType }))));
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const ci = (vals, rs) => { const by = new Map(); vals.forEach((v, i) => { const k = rs[i].game; by.set(k, [...(by.get(k) ?? []), v]); }); const m = mean(vals); let s = 0; for (const g of by.values()) s += g.reduce((a, b) => a + (b - m), 0) ** 2; return `${m >= 0 ? "+" : ""}${m.toFixed(3)} ± ${((1.96 * Math.sqrt(s)) / vals.length).toFixed(3)}`; };
const bad = rows.reduce((s, r) => s + r.v.flat().filter((x) => x === null || Number.isNaN(x)).length, 0), all = rows.reduce((s, r) => s + r.v.flat().length, 0);
console.log(`${rows.length} positions, ${new Set(rows.map((r) => r.game)).size} games, ${bad} of ${all} playouts broken`);
for (const r of rows) r.v = r.v.map((l) => l.map((x) => x ?? r.lead));
const M = rows[0].v[0].length;
console.log("\nEach plan used every time, touchdowns to half time against today");
names.forEach((n, k) => { if (k) console.log(n.padEnd(10), ci(rows.map((r) => mean(r.v[k].map((x, j) => x - r.v[0][j]))), rows), " same dice, same score", (100 * mean(rows.map((r) => mean(r.v[k].map((x, j) => +(x === r.v[0][j])))))).toFixed(0) + "%"); });
const halves = [0, 1].map((h) => Array.from({ length: M }, (_, j) => j).filter((j) => j % 2 === h));
const gainOf = (r, need, allowed = names.map((_, k) => k)) => mean([0, 1].map((h) => { const pick = halves[h], check = halves[1 - h]; let best = 0, top = need; for (const k of allowed) { if (!k) continue; const d = pick.map((j) => r.v[k][j] - r.v[0][j]), m = mean(d), sd = Math.sqrt(mean(d.map((x) => (x - m) ** 2)) / d.length) || 1, z = m / sd; if (m > 0 && z > top) { top = z; best = k; } } r.pick = best; return best ? mean(check.map((j) => r.v[best][j] - r.v[0][j])) : 0; }));
console.log(`\nBest plan for the position, picked on ${M / 2} tries, scored on the other ${M / 2}`);
for (const need of [0, 1, 1.5, 2, 2.5]) { const g = rows.map((r) => gainOf(r, need)); console.log(`needs a lead of ${need} errors`.padEnd(28), ci(g, rows), ` leaves today's play in ${(100 * mean(rows.map((r) => +(r.pick !== 0)))).toFixed(0)}%`); }
const cut = (label, key) => { console.log(`\n${label}`); for (const k of [...new Set(rows.map(key))].sort()) { const rs = rows.filter((r) => key(r) === k); console.log(String(k).padEnd(14), String(rs.length).padStart(5), ci(rs.map((r) => gainOf(r, 1)), rs)); } };
cut("By turns left after this one", (r) => r.left); cut("By game type", (r) => r.gt); cut("By lead", (r) => Math.max(-2, Math.min(2, r.lead)));
const F = sets[0].features, ours = F.indexOf("ours"), theirs = F.indexOf("theirs"); cut("By ball", (r) => (r.f[ours] ? "ours" : r.f[theirs] ? "theirs" : "loose"));
