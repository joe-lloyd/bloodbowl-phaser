// fit_truth.mjs <dir...>: least squares inside a position, whole games held out. Prints how well sets of facts explain what followed and the weights
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
const shards = process.argv.slice(2).flatMap((d) => readdirSync(d).map((s) => path.join(d, s))).filter((s) => existsSync(path.join(s, "columns.json")) && existsSync(path.join(s, "Y.f32")));
const cols = JSON.parse(readFileSync(path.join(shards[0], "columns.json"), "utf8")), HEAD = 20, W = HEAD + cols.length;
const buf = (f, T) => { const b = readFileSync(f); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const rows = [];
for (const s of shards) { const y = buf(path.join(s, "Y.f32"), Float32Array), k = buf(path.join(s, "K.i32"), Int32Array); if (y.length / W !== k.length / 6) throw new Error(`${s}: ${y.length / W} rows and ${k.length / 6} keys`);
  for (let i = 0; i < k.length / 6; i++) rows.push({ seed: k[i * 6], root: `${k[i * 6]}/${k[i * 6 + 1]}`, option: k[i * 6 + 2], sample: k[i * 6 + 3], y: y.subarray(i * W, i * W + W) }); }
const gap = (y, at) => (y[at] - (y[at + 1] + y[at + 2] + y[at + 3]) / 3) / 10;
// columns: cut 0-3, reply 4-7, our next turn 8-11, end 12-15, today 16, full 17, td 18, ended 19
for (const r of rows) { r.truth = gap(r.y, 12); r.next = gap(r.y, 8); r.reply = gap(r.y, 4); r.cut = gap(r.y, 0); r.today = r.y[16]; }
const groups = Map.groupBy(rows, (r) => r.root), seeds = [...new Set(rows.map((r) => r.seed))]; const foldOf = new Map(seeds.map((s, i) => [s, i % 5]));
const inside = (value) => { const out = new Float64Array(rows.length); for (const g of groups.values()) { let m = 0; for (const r of g) m += value(r); m /= g.length; for (const r of g) out[r.i] = value(r) - m; } return out; };
rows.forEach((r, i) => (r.i = i));
const T = inside((r) => r.truth), r2 = (score) => { const s = inside(score); let a = 0, b = 0; for (let i = 0; i < T.length; i++) { a += (T[i] - s[i]) ** 2; b += T[i] ** 2; } return 1 - a / b; };
const corr = (score) => { const s = inside(score); let a = 0, b = 0, c = 0; for (let i = 0; i < T.length; i++) { a += T[i] * s[i]; b += T[i] ** 2; c += s[i] ** 2; } return a / Math.sqrt(b * c); };
console.log(`${rows.length} rows, ${groups.size} positions, ${seeds.length} games; truth sd inside a position ${Math.sqrt(T.reduce((a, b) => a + b * b, 0) / T.length).toFixed(3)} touchdowns`);
console.log(`today's score: explains ${r2((r) => r.today).toFixed(4)}, correlation ${corr((r) => r.today).toFixed(4)}; points at the cut alone ${corr((r) => r.cut).toFixed(4)}; after the reply ${corr((r) => r.reply).toFixed(4)}; after our next turn ${corr((r) => r.next).toFixed(4)}`);
function solve(names, train, ridge) { const idx = names.map((n) => HEAD + cols.indexOf(n)), p = idx.length; if (idx.some((i) => i < HEAD)) throw new Error("unknown fact"); const A = Array.from({ length: p }, () => new Float64Array(p + 1)), sd = new Float64Array(p); let n = 0;
  const X = idx.map((c) => inside((r) => r.y[c])); const keep = rows.filter((r) => train(r)).map((r) => r.i); for (let a = 0; a < p; a++) { for (const i of keep) sd[a] += X[a][i] ** 2; sd[a] = Math.sqrt(sd[a] / keep.length); } n = keep.length;
  const live = [...sd].map((s, i) => [s, i]).filter(([s]) => s > 1e-7).map(([, i]) => i); const q = live.length, M = Array.from({ length: q }, () => new Float64Array(q + 1));
  for (let a = 0; a < q; a++) { const xa = X[live[a]], sa = sd[live[a]]; for (let b = a; b < q; b++) { const xb = X[live[b]], sb = sd[live[b]]; let v = 0; for (const i of keep) v += xa[i] * xb[i]; M[a][b] = M[b][a] = v / sa / sb; } let v = 0; for (const i of keep) v += xa[i] * T[i]; M[a][q] = v / sa; M[a][a] += ridge; }
  for (let i = 0; i < q; i++) { const d = M[i][i]; for (let j = i; j <= q; j++) M[i][j] /= d; for (let r = 0; r < q; r++) if (r !== i) { const f = M[r][i]; if (f) for (let j = i; j <= q; j++) M[r][j] -= f * M[i][j]; } }
  const w = new Float64Array(p); live.forEach((c, i) => (w[c] = M[i][q] / sd[c])); return { idx, w, n }; }
const score = ({ idx, w }, r) => idx.reduce((s, c, i) => s + w[i] * r.y[c], 0);
// choosing: score on half of the samples, truth on the other half
function choice(value) { const byGame = new Map(); for (const g of groups.values()) for (const half of [0, 1]) { const options = Map.groupBy(g, (r) => r.option), mean = (v, f) => v.reduce((s, r) => s + f(r), 0) / v.length; const list = [...options.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => ({ s: mean(v.filter((r) => r.sample % 2 === half), value), t: mean(v.filter((r) => r.sample % 2 !== half), (r) => r.truth) })); const pick = list.reduce((a, b) => (b.s > a.s ? b : a)); const x = byGame.get(g[0].seed) ?? []; x.push(pick.t - list[0].t); byGame.set(g[0].seed, x); } const v = [...byGame.values()].map((x) => x.reduce((a, b) => a + b, 0) / x.length), m = v.reduce((a, b) => a + b, 0) / v.length; return { m, v, e: 1.96 * Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1) / v.length) }; }
const old = cols.slice(0, cols.indexOf("driveOver") + 1).filter((n) => n !== "turns"), fight = cols.filter((n) => n.startsWith("b_")).concat(["rivalToGoal", "rivalScores"]), scrum = cols.slice(cols.indexOf("giftBlocks"));
const sets = { "points only": ["lead", "leaderGap", "meanGap"], "today's facts": old, "+ mean gap": [...old, "meanGap"], "+ ball": [...old, "meanGap", ...fight], "+ scrum": [...old, ...scrum], "all": [...old, ...fight, ...scrum] };
const t0 = choice((r) => r.today); console.log(`picking with today's score: ${t0.m.toFixed(3)} +- ${t0.e.toFixed(3)} touchdowns a decision over the planner's first play`);
const RIDGE = Number(process.env.RIDGE ?? 300); let last;
for (const [name, names] of Object.entries(sets)) { const s = new Float64Array(rows.length); for (let f = 0; f < 5; f++) { const m = solve(names, (r) => foldOf.get(r.seed) !== f, RIDGE); for (const r of rows) if (foldOf.get(r.seed) === f) s[r.i] = score(m, r); } const c = choice((r) => s[r.i]), d = c.v.map((x, i) => x - t0.v[i]), dm = d.reduce((a, b) => a + b, 0) / d.length, de = 1.96 * Math.sqrt(d.reduce((a, b) => a + (b - dm) ** 2, 0) / (d.length - 1) / d.length); console.log(`${name.padEnd(14)} ${String(names.length).padStart(3)} facts: explains ${r2((r) => s[r.i]).toFixed(4)}, correlation ${corr((r) => s[r.i]).toFixed(4)}, picking ${c.m.toFixed(3)}, against today ${dm >= 0 ? "+" : ""}${dm.toFixed(3)} +- ${de.toFixed(3)}`); last = names; }
const m = solve(last, () => true, RIDGE), w = Object.fromEntries(last.map((n, i) => [n, Number(m.w[i].toPrecision(4))])); console.log(`WEIGHTS ${JSON.stringify(w)}`); if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(w));
