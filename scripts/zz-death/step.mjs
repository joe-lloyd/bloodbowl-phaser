// step.mjs <base json> <rate> <fit json file>: moves every price along its shrunk slope
import { readFileSync } from "node:fs";
const [baseText, rate, file] = process.argv.slice(2);
const src = readFileSync("src/simulation/ai/weights.ts", "utf8"), block = src.slice(src.indexOf("DEFAULT_WEIGHTS = {"), src.indexOf("} as const"));
const base = { ...Object.fromEntries([...block.matchAll(/^\s+(\w+): ([\d.]+),/gm)].map((m) => [m[1], Number(m[2])])), ...JSON.parse(baseText) };
const fit = JSON.parse(readFileSync(file, "utf8").split("\n").findLast((l) => l.startsWith("{")));
const out = { ...JSON.parse(baseText) }; let gain = 0; const cap = new Set(["safeScore", "safeMove", "sureBlock", "pickupMin"]);
for (const [n, [b, e]] of Object.entries(fit)) { const z = b / e, d = Math.max(-1.2, Math.min(1.2, b * Math.max(0, 1 - 1.5 / z ** 2) * Number(rate))); if (d === 0) continue; gain += b * Math.max(0, 1 - 1.5 / z ** 2) * d; const v = base[n] * Math.exp(d); out[n] = Number((cap.has(n) ? Math.min(0.99, v) : v).toPrecision(3)); }
console.error(`expected gain ${gain.toFixed(1)} points`); console.log(JSON.stringify(out));
