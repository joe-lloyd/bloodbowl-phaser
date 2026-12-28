// fit_tune.mjs <rows...>: slope of points and places per unit of log price
import { readFileSync } from "node:fs";
const src = readFileSync("src/simulation/ai/weights.ts", "utf8"), block = src.slice(src.indexOf("DEFAULT_WEIGHTS = {"), src.indexOf("} as const"));
const skip = new Set(["kickDepth", "kickWide", "seasonInjury", "hurtRate", "sendOffRate", "lateProgress", "wallSide"]);
const w = [...block.matchAll(/^\s+(\w+): ([\d.]+),/gm)].map((m) => [m[1], m[1] === "point" ? 10 : Number(m[2])]);
export const NAMES = w.filter(([n, v]) => v > 0 && !skip.has(n)).map(([n]) => n);
const rows = process.argv.slice(2).flatMap((f) => readFileSync(f, "utf8").split("\n").filter((l) => l.startsWith("ROW ")).map((l) => JSON.parse(l.slice(4))));
const p = NAMES.length, n = rows.length; if (rows[0].d.length !== p) throw new Error(`${rows[0].d.length} prices in the rows, ${p} names`);
const D = rows.map((r) => r.d.map((x) => 2 * x)), A = Array.from({ length: p }, (_, i) => Array.from({ length: 2 * p }, (_, j) => (j === i + p ? 1 : j < p ? D.reduce((s, d) => s + d[i] * d[j], 0) : 0)));
for (let i = 0; i < p; i++) { const q = A[i][i]; for (let j = 0; j < 2 * p; j++) A[i][j] /= q; for (let r = 0; r < p; r++) if (r !== i) { const f = A[r][i]; for (let j = 0; j < 2 * p; j++) A[r][j] -= f * A[i][j]; } }
const inv = A.map((r) => r.slice(p));
const fit = (key) => { const xy = Array.from({ length: p }, (_, i) => D.reduce((s, d, k) => s + d[i] * rows[k][key], 0)), b = inv.map((r) => r.reduce((s, v, j) => s + v * xy[j], 0)); const sse = rows.reduce((s, r, k) => s + (r[key] - D[k].reduce((t, v, j) => t + v * b[j], 0)) ** 2, 0), sst = rows.reduce((s, r) => s + r[key] ** 2, 0), s2 = sse / (n - p); return { b, e: inv.map((r, i) => Math.sqrt(r[i] * s2)), r2: 1 - sse / sst, sd: Math.sqrt(sst / n) }; };
const P = fit("points"), Q = fit("places"), chi = P.b.reduce((s, v, i) => s + (v / P.e[i]) ** 2, 0);
console.log(`${n} matches, ${p} prices, mean points a seat ${(rows.reduce((s, r) => s + r.all, 0) / n).toFixed(1)}, sd ${P.sd.toFixed(1)}, R2 ${P.r2.toFixed(3)} (chance ${(p / n).toFixed(3)}), sum z2 ${chi.toFixed(0)}`);
for (const i of NAMES.map((_, i) => i).sort((a, b) => Math.abs(P.b[b] / P.e[b]) - Math.abs(P.b[a] / P.e[a]))) console.log(`${NAMES[i].padEnd(18)} points ${P.b[i].toFixed(2).padStart(6)} +- ${(1.96 * P.e[i]).toFixed(2)}  z ${(P.b[i] / P.e[i]).toFixed(1).padStart(5)}   places ${Q.b[i].toFixed(3).padStart(6)}  z ${(Q.b[i] / Q.e[i]).toFixed(1).padStart(5)}`);
if (process.env.OUT) console.log(JSON.stringify(Object.fromEntries(NAMES.map((m, i) => [m, [P.b[i], P.e[i]]]))));
