// look.mjs <file...>: does the end-of-turn score still find the best play when Hard plays the later turns, and what are the threat facts worth then?
import { readFileSync } from "node:fs";
const data = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f, "utf8")));
const F = data[0].features, X = data[0].facts, games = data.flatMap((d) => d.games).filter((g) => g.rows.length);
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const P = []; // positions: plays x tries for each measure
games.forEach((g, gi) => g.rows.forEach((r) => {
  const tries = r.plays[0].cut.length, ok = [...Array(tries).keys()].filter((j) => r.plays.every((p) => p.cut[j] !== null));
  if (ok.length < 2) return;
  const m = (k) => r.plays.map((p) => ok.map((j) => p[k][j]));
  P.push({ gi, type: g.gameType, r, cut: m("cut"), nextP: m("nextP"), nextH: m("nextH"), leadP: m("leadP"), leadH: m("leadH"), x: m("x"), f: m("f"), kind: m("kind"), n: ok.length });
}));
const nG = games.length, boot = (stat, n = 2000) => { let s = 12345; const u = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; const by = Array.from({ length: nG }, () => []); P.forEach((p, i) => by[p.gi].push(i)); const v = []; for (let b = 0; b < n; b++) { const ix = []; for (let k = 0; k < nG; k++) ix.push(...by[Math.floor(u() * nG)]); v.push(stat(ix)); } v.sort((a, b) => a - b); return [v[Math.floor(n * 0.025)], v[Math.floor(n * 0.975)]]; };
const all = P.map((_, i) => i), show = (name, stat, d = 3) => { const [l, h] = boot(stat); console.log(`${name.padEnd(58)} ${stat(all).toFixed(d)} [${l.toFixed(d)}, ${h.toFixed(d)}]`); };
const centre = (v) => { const m = mean(v); return v.map((x) => x - m); };
const halves = (m) => [0, 1].map((h) => centre(m.map((row) => mean(row.filter((_, j) => j % 2 === h)))));
console.log(`${nG} games ${P.length} positions ${P.reduce((s, p) => s + p.cut.length * p.n, 0)} lines, drive over ${mean(P.flatMap((p) => p.kind.flat())).toFixed(2)}`);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const H = Object.fromEntries(["cut", "nextP", "nextH", "leadP", "leadH"].map((k) => [k, P.map((p) => halves(p[k]))]));
const cov = (a, b) => (ix) => { let s = 0, n = 0; for (const i of ix) { const A = H[a][i], B = H[b][i]; s += (dot(A[0], B[1]) + dot(A[1], B[0])) / 2; n += A[0].length - 1; } return s / n; };
const corr = (a, b) => (ix) => cov(a, b)(ix) / Math.sqrt(Math.max(1e-9, cov(a, a)(ix)) * Math.max(1e-9, cov(b, b)(ix)));
for (const k of ["leadP", "leadH", "nextP", "nextH", "cut"]) show(`plays truly differ, sd of ${k}`, (ix) => Math.sqrt(Math.max(0, cov(k, k)(ix))));
for (const [a, b] of [["cut", "leadP"], ["cut", "leadH"], ["leadP", "leadH"], ["nextP", "leadH"], ["nextH", "leadH"], ["cut", "nextH"], ["cut", "nextP"]]) show(`agreement ${a} with ${b}`, corr(a, b));
const argmax = (v) => v.indexOf(Math.max(...v));
const gain = (by, on) => (ix) => mean(ix.map((i) => { const c = halves(P[i][by]), t = halves(P[i][on]); const all = centre(P[i].cut.map(mean)); return ((t[1][argmax(c[0])] - t[1][argmax(H.cut[i][0])]) + (t[0][argmax(c[1])] - t[0][argmax(H.cut[i][1])])) / 2; }));
for (const by of ["nextP", "nextH", "leadP", "leadH"]) show(`picking by ${by} instead of the score, worth in leadH`, gain(by, "leadH"));
function solve(A, b) { const n = b.length, M = A.map((r, i) => [...r, b[i]]); for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; if (Math.abs(M[i][i]) < 1e-9) continue; for (let r = 0; r < n; r++) if (r !== i) { const q = M[r][i] / M[i][i]; if (q) for (let c = i; c <= n; c++) M[r][c] -= q * M[i][c]; } } return M.map((r, i) => (Math.abs(r[i]) < 1e-9 ? 0 : r[n] / r[i])); }
// each fact beside the score: truth = a * score + b * fact, inside a position
const inside = (p, get) => { const m = p.cut.map((row, i) => row.map((_, j) => get(p, i, j))), q = m[0].length, c = [...Array(q).keys()].map((j) => mean(m.map((r) => r[j]))); return m.flatMap((r) => r.map((v, j) => v - c[j])); };
for (const truth of ["leadP", "leadH", "nextH"]) {
  console.log(`\nworth of one more of each fact beside the score, judged by ${truth}`);
  X.forEach((name, k) => {
    const S = P.map((p) => { const t = inside(p, (q, i, j) => q[truth][i][j]), s = inside(p, (q, i, j) => q.cut[i][j]), f = inside(p, (q, i, j) => q.x[i][j][k]); return [dot(s, s), dot(s, f), dot(f, f), dot(s, t), dot(f, t)]; });
    const stat = (ix) => { const z = [0, 0, 0, 0, 0]; for (const i of ix) S[i].forEach((v, c) => (z[c] += v)); return solve([[z[0], z[1]], [z[1], z[2] + 1e-6]], [z[3], z[4]])[1]; };
    show("  " + name, stat);
  });
}
