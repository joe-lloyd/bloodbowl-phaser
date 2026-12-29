// picks.mjs <file>: what picking by one more round of looking ahead is worth, on both yardsticks and with fewer tries
import { readFileSync } from "node:fs";
const d = JSON.parse(readFileSync(process.argv[2], "utf8")), P = [], mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
d.games.forEach((g, gi) => g.rows.forEach((r) => P.push({ gi, type: g.gameType, half2: r.half2, left: r.left, m: (k) => r.plays.map((p) => p[k]) })));
const nG = d.games.length, by = Array.from({ length: nG }, () => []); P.forEach((p, i) => by[p.gi].push(i));
const scores = { cut: (p) => p.m("cut"), nextP: (p) => p.m("nextP"), nextH: (p) => p.m("nextH"), both: (p) => p.m("cut").map((r, i) => r.map((v, j) => (v + p.m("nextP")[i][j]) / 2)), first: (p) => p.m("cut").map((r, i) => r.map(() => -i)) };
const truths = { leadH: (p) => p.m("leadH"), leadP: (p) => p.m("leadP"), mean: (p) => p.m("leadH").map((r, i) => r.map((v, j) => (v + p.m("leadP")[i][j]) / 2)) };
const top = (v) => v.indexOf(Math.max(...v));
let s = 7; const u = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
for (const tries of [6, 3]) for (const truth of Object.keys(truths)) for (const [a, b] of [["cut", "first"], ["nextP", "cut"], ["nextH", "cut"], ["both", "cut"]]) {
  const v = P.map((p) => { const A = scores[a](p), B = scores[b](p), T = truths[truth](p), out = []; for (let rep = 0; rep < 40; rep++) { const o = [...Array(12).keys()].sort(() => u() - 0.5), use = o.slice(0, tries), rest = o.slice(6), m = (M, ix) => M.map((r) => mean(ix.map((j) => r[j]))); const t = m(T, rest); out.push(t[top(m(A, use))] - t[top(m(B, use))]); } return mean(out); });
  const bs = []; for (let k = 0; k < 2000; k++) { let t = 0, n = 0; for (let g = 0; g < nG; g++) for (const i of by[Math.floor(u() * nG)]) { t += v[i]; n++; } bs.push(t / n); } bs.sort((x, y) => x - y);
  console.log(`${tries} tries, truth ${truth.padEnd(5)} ${a.padEnd(5)} over ${b.padEnd(5)} ${mean(v).toFixed(3)} [${bs[50].toFixed(3)}, ${bs[1949].toFixed(3)}]`);
}
